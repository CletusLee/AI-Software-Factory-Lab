import base64
import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit
from fastapi import HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from agno.agent import Agent
from agno.models.openai import OpenAIChat
from agno.db.postgres import PostgresDb
from agno.os import AgentOS, QueueConfig
from integration.registry import load
from agno.skills import Skills, LocalSkills
from native_workflows import (find_candidate_evidence, make_agents, make_teams,
                              build_workflows, make_work_item_context_tool,
                              SCENARIO_ROOT, load_work_item,
                              WORK_ITEM_CONTEXT_INSTRUCTIONS,
                              WORK_ITEM_RUN_CONTEXT)

registry = load()

# 1. 設定 OpenTelemetry -> Self-Hosted Langfuse
pk = os.getenv("LANGFUSE_PUBLIC_KEY", "").strip()
sk = os.getenv("LANGFUSE_SECRET_KEY", "").strip()
otel_endpoint = os.getenv("LANGFUSE_OTEL_ENDPOINT", "").strip()

langfuse_tracing_enabled = bool(pk and sk and otel_endpoint)
if langfuse_tracing_enabled:
    from opentelemetry import trace
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import SimpleSpanProcessor
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
    from openinference.instrumentation.agno import AgnoInstrumentor
    from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor

    auth_token = base64.b64encode(f"{pk}:{sk}".encode("utf-8")).decode("utf-8")
    provider = TracerProvider()
    exporter = OTLPSpanExporter(
        endpoint=otel_endpoint,
        headers={"Authorization": f"Basic {auth_token}"},
    )
    # 使用 SimpleSpanProcessor 確保測試期間 Trace 立即送達 Langfuse
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    trace.set_tracer_provider(provider)
    AgnoInstrumentor().instrument()
    print("[Observability] Langfuse OTel tracing enabled.")
else:
    print("[Observability] LANGFUSE keys not set yet; running without OTel export.")

# 2. 連接 PostgreSQL (儲存 Session、Run 與 Trace)
db = PostgresDb(db_url=os.getenv("DATABASE_URL"))

# 3. 範例 Tool：模擬第 1/2 課的 Ticket 依賴與證據檢查
def check_ticket_readiness(work_item_id: str, scenario: str = "stale",
                           candidate_revision: str = "") -> dict:
    """查詢 repository 中的工作項目 fixture；不連接外部工單或 CI 系統。"""
    work_id = work_item_id.strip().upper()
    if not re.fullmatch(r"[A-Z0-9][A-Z0-9_-]{0,63}", work_id):
        return {"work_item_id": work_item_id, "recommendation": "UNKNOWN", "reason": "工作項目 ID 格式無效"}
    scenario_dir = (Path('/app/scenarios') / work_id.lower()).resolve()
    if Path('/app/scenarios').resolve() not in scenario_dir.parents:
        return {"work_item_id": work_id, "recommendation": "UNKNOWN", "reason": "工作項目路徑無效"}
    try:
        work_item = json.loads((scenario_dir / 'work-item.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {"work_item_id": work_id, "recommendation": "UNKNOWN", "reason": "本機範例中沒有此工作項目"}
    if work_item.get('id') != work_id:
        return {"work_item_id": work_id, "recommendation": "UNKNOWN", "reason": "工作項目定義 ID 不符"}
    if scenario not in ("stale", "passed", "timeout"):
        return {"work_item_id": work_id, "recommendation": "UNKNOWN", "reason": "未知示範情境"}
    result = {
        "work_item_id": work_id,
        "scenario": scenario,
        "source": "repository 工作項目 fixture；外部工單或 CI 非實際紀錄",
        "target_transition": "Release Review",
        "candidate_commit": "a1b2c3d",
        "spec": {"status": "approved", "ref": f"local-demo://spec/{work_id}-v1", "owner": "模擬 Domain Owner"},
        "oracle": {"status": "approved", "ref": f"local-demo://oracle/{work_id}-v1", "owner": "模擬 QA"},
        "note": "此為送審建議，正式驗收與發布由授權人員決定。",
    }
    if scenario == "timeout":
        result.update({"ci": {"status": "UNKNOWN", "reason": "模擬 CI 查詢逾時"}, "recommendation": "UNKNOWN", "reason": "無法確認候選版本測試結果"})
    elif scenario == "stale":
        result.update({"ci": {"status": "PASS", "tested_commit": "f0e1d2c", "ref": "local-demo://ci/run-101"}, "recommendation": "NOT READY", "reason": "綠燈測試的 commit 與候選版本不一致"})
    else:
        candidate = find_candidate_evidence(work_id, candidate_revision)
        if candidate is None:
            result.update({"ci": {"status": "UNKNOWN", "candidate_revision": candidate_revision or "UNKNOWN",
                                   "reason": "找不到與指定候選版本相符的本機測試證據"},
                           "recommendation": "UNKNOWN", "reason": "需提供候選 revision 並確認對應工作目錄中的測試證據"})
        else:
            test_status = candidate.get('test_status', 'UNKNOWN')
            recommendation = 'READY' if test_status == 'PASS' else (
                'NOT READY' if test_status == 'FAIL' else 'UNKNOWN')
            result.update({"ci": {"status": test_status, "tested_revision": candidate.get('candidate_revision'),
                                   "candidate_revision": candidate_revision,
                                   "run_id": candidate.get('workspace_id'),
                                   "ref": candidate.get('evidence_path'),
                                   "source": "PAY-482 隔離候選目錄中的實際本機測試結果；外部 CI 與 commit 仍為模擬",
                                   "test_output": candidate.get('test_output', '')},
                           "recommendation": recommendation,
                           "reason": "指定候選版本的本機驗收測試通過，模擬送審資料齊備" if recommendation == 'READY'
                           else "指定候選版本的本機驗收測試未通過或結果未知"})
    return result

# 4. 建立試點 Agent
factory_agent = Agent(
    id="sdlc-ticket-agent",
    name="SDLC Ticket & Spec Assistant",
    model=OpenAIChat(
        id=os.getenv("MODEL_ID", "gpt-4o-mini"),
        api_key=os.getenv("OPENAI_API_KEY"),
        base_url=os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1"),
    ),
    db=db,
    tools=[check_ticket_readiness, make_work_item_context_tool('sdlc-ticket-agent')],
    instructions=[registry['agents']['sdlc-ticket-agent']['prompt'], WORK_ITEM_CONTEXT_INSTRUCTIONS,
                  '只有拿到候選測試證據中的 candidate_revision 才可查 READY。未提供時回報 UNKNOWN，不要改跑其他工單的測試。'],
    skills=Skills(loaders=[LocalSkills(str(registry['root'] / 'skills' / skill))
                           for skill in registry['agents']['sdlc-ticket-agent']['skills']]),
    markdown=True,
)

# 5. 初始化 AgentOS (強制關閉 Agno 外部遙測)
demo_agents = make_agents()
demo_teams = make_teams(demo_agents, db)
demo_workflows = build_workflows(demo_agents, demo_teams, db)

agent_os = AgentOS(
    db=db,
    agents=[factory_agent, *demo_agents.values()],
    teams=demo_teams,
    workflows=demo_workflows,
    queue=QueueConfig(durable=True),
    telemetry=False,
)
app = agent_os.get_app()
if langfuse_tracing_enabled:
    FastAPIInstrumentor.instrument_app(app)


@app.middleware('http')
async def bind_work_item_run_context(request, call_next):
    token = WORK_ITEM_RUN_CONTEXT.set({})
    try:
        if request.method == 'POST':
            route_parts = request.url.path.strip('/').split('/')
            if (len(route_parts) == 3 and route_parts[0] == 'workflows'
                    and route_parts[2] == 'runs'):
                known_workflows = {workflow.id for workflow in demo_workflows}
                if route_parts[1] not in known_workflows:
                    return JSONResponse(status_code=404, content={'detail': 'Workflow not found.'})

        if request.method == 'POST' and request.url.path.endswith('/runs'):
            context = {key: request.headers[header] for key, header in {
                'work_id': 'x-agno-work-id',
                'scenario_id': 'x-agno-scenario-id',
                'fixture_id': 'x-agno-fixture-id',
                'skill_variant': 'x-agno-skill-variant',
                'workspace_id': 'x-agno-workspace-id',
            }.items() if request.headers.get(header)}
            work_id = context.get('work_id')
            scenario_id = context.get('scenario_id')
            if scenario_id and not work_id:
                return JSONResponse(status_code=400, content={
                    'detail': 'A work item is required when selecting a scenario.'
                })
            if work_id:
                try:
                    _, item = load_work_item(work_id)
                except (OSError, ValueError, TypeError, AttributeError):
                    return JSONResponse(status_code=400, content={
                        'detail': 'The selected work item is not available.'
                    })
                if scenario_id:
                    evidence = item.get('evidence', {}) if isinstance(item, dict) else {}
                    scenarios = evidence.get('scenarios', {}) if isinstance(evidence, dict) else {}
                    if not isinstance(scenarios, dict) or scenario_id not in scenarios:
                        return JSONResponse(status_code=400, content={
                            'detail': 'The selected scenario is not available for this work item.'
                        })
            if context:
                WORK_ITEM_RUN_CONTEXT.set(context)
        return await call_next(request)
    finally:
        WORK_ITEM_RUN_CONTEXT.reset(token)

@app.get('/factory/revision')
def factory_revision():
    return {'revision': registry['revision'], 'agents': len(registry['agents']),
            'teams': len(registry['teams']), 'workflows': len(registry['workflows'])}


@app.get('/factory/catalog')
def factory_catalog():
    """Return the complete Factory skill catalog and reverse agent references."""
    skills = []
    for skill_id in sorted(registry['skills']):
        definition = factory_skill(skill_id)
        agents = [
            {'id': agent['id'], 'name': agent['name']}
            for agent in registry['agents'].values()
            if skill_id in agent.get('skills', [])
        ]
        skills.append({**definition, 'agents': agents})
    return {
        'revision': registry['revision'],
        'scope': 'complete Factory definition snapshot',
        'skills': skills,
    }


EXPERIMENT_RUN_METADATA_KEYS = {
    'poc', 'target', 'dimension', 'split', 'variant', 'agent_id',
    'definition_revision', 'runtime_versions', 'langfuse_server_version',
    'langfuse_image_ids', 'runtime_code_revision', 'case_file_revision',
    'scenario_revisions', 'model', 'model_parameters', 'cost_source', 'case_count',
}


def _langfuse_client_for_experiments():
    if not pk or not sk:
        raise HTTPException(status_code=503, detail='Langfuse dataset access is not configured.')
    try:
        from langfuse import get_client

        return get_client()
    except Exception as error:
        raise HTTPException(status_code=503, detail='Langfuse dataset access is unavailable.') from error


def _experiment_metadata(value):
    if not isinstance(value, dict):
        return {}
    return {key: value[key] for key in EXPERIMENT_RUN_METADATA_KEYS if key in value}


@app.get('/factory/experiments/runs')
def factory_experiment_runs():
    """List read-only Agno POC dataset runs from the configured Langfuse project."""
    client = _langfuse_client_for_experiments()
    try:
        datasets_page = client.api.datasets.list(page=1, limit=100)
        datasets = datasets_page.data
        runs = []
        dataset_count = getattr(datasets_page.meta, 'total_items', len(datasets))
        truncated = getattr(datasets_page.meta, 'total_pages', 1) > 1
        for dataset in datasets:
            page = client.get_dataset_runs(dataset_name=dataset.name, page=1, limit=100)
            truncated = truncated or getattr(page.meta, 'total_pages', 1) > 1
            for run in page.data:
                metadata = _experiment_metadata(run.metadata)
                if metadata.get('poc') != 'agno':
                    continue
                runs.append({
                    'id': run.id,
                    'name': run.name,
                    'description': run.description,
                    'dataset_id': run.dataset_id,
                    'dataset_name': run.dataset_name,
                    'created_at': run.created_at,
                    'updated_at': run.updated_at,
                    'metadata': metadata,
                })
        runs.sort(key=lambda row: row['created_at'], reverse=True)
        returned_count = len(runs)
        if len(runs) > 500:
            runs = runs[:500]
            truncated = True
        return {
            'data': runs,
            'meta': {
                'dataset_count': dataset_count,
                'returned_count': min(returned_count, 500),
                'truncated': truncated,
            },
        }
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=503, detail='Langfuse dataset runs could not be loaded.') from error


def _json_value(value):
    if not isinstance(value, str):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return value


@app.get('/factory/experiments/runs/{dataset_name}/{run_name}')
def factory_experiment_run_detail(dataset_name: str, run_name: str):
    """Load one Agno POC dataset run with paired-case inputs, outputs, scores, and trace links."""
    client = _langfuse_client_for_experiments()
    try:
        run = client.get_dataset_run(dataset_name=dataset_name, run_name=run_name)
    except Exception as error:
        raise HTTPException(status_code=404, detail='Langfuse dataset run was not found.') from error

    metadata = _experiment_metadata(run.metadata)
    if metadata.get('poc') != 'agno':
        raise HTTPException(status_code=404, detail='Langfuse dataset run was not found.')

    try:
        run_items = client.api.dataset_run_items.list(
            dataset_id=run.dataset_id,
            run_name=run.name,
            page=1,
            limit=100,
        )
    except Exception as error:
        raise HTTPException(status_code=503, detail='Langfuse dataset run items could not be loaded.') from error

    items = []
    for run_item in run_items.data:
        try:
            dataset_item = client.api.dataset_items.get(id=run_item.dataset_item_id)
        except Exception:
            dataset_item = None

        observations = []
        scores = []
        if run_item.trace_id:
            try:
                observations = client.api.observations.get_many(
                    trace_id=run_item.trace_id,
                    limit=100,
                    parse_io_as_json=True,
                ).data
            except Exception:
                observations = []
            try:
                scores = client.api.scores.get_many(
                    trace_id=run_item.trace_id,
                    limit=100,
                ).data
            except Exception:
                scores = []

        observation = next(
            (row for row in observations if row.id == run_item.observation_id),
            None,
        )
        if observation is None:
            observation = next((row for row in observations if row.is_root_observation), None)

        output = _json_value(observation.output) if observation is not None else None
        output_record = output if isinstance(output, dict) else {}
        case_metadata = dataset_item.metadata if dataset_item and isinstance(dataset_item.metadata, dict) else {}
        component_type = metadata.get('target') if metadata.get('target') in ('agent', 'workflow') else None
        component_id = (
            output_record.get('agent_id')
            or output_record.get('workflow_id')
            or metadata.get('agent_id')
            or ('software-delivery' if component_type == 'workflow' else None)
        )
        trace_url = None
        if run_item.trace_id:
            try:
                internal_url = client.get_trace_url(trace_id=run_item.trace_id)
                if internal_url:
                    trace_path = urlsplit(internal_url)
                    public_base = os.getenv('LANGFUSE_PUBLIC_URL', 'http://127.0.0.1:3001').rstrip('/')
                    trace_url = public_base + trace_path.path
                    if trace_path.query:
                        trace_url += '?' + trace_path.query
            except Exception:
                trace_url = None

        items.append({
            'dataset_item_id': run_item.dataset_item_id,
            'metadata': case_metadata,
            'input': dataset_item.input if dataset_item else None,
            'expected_output': dataset_item.expected_output if dataset_item else None,
            'actual_output': output,
            'scores': [
                {
                    'id': score.id,
                    'name': score.name,
                    'value': score.value,
                    'data_type': score.data_type,
                    'comment': score.comment,
                    'source': score.source,
                    'created_at': score.created_at,
                }
                for score in scores
                if (not score.observation_id or score.observation_id == run_item.observation_id)
                and (not score.dataset_run_id or score.dataset_run_id == run.id)
            ],
            'trace_id': run_item.trace_id,
            'trace_url': trace_url,
            'agno_run_id': output_record.get('agno_run_id') or output_record.get('run_id'),
            'session_id': output_record.get('session_id'),
            'component_type': component_type,
            'component_id': component_id,
            'status': output_record.get('status'),
        })

    return {
        'id': run.id,
        'name': run.name,
        'dataset_id': run.dataset_id,
        'dataset_name': run.dataset_name,
        'created_at': run.created_at,
        'metadata': metadata,
        'items': items,
        'meta': {'returned_count': len(items), 'truncated': getattr(run_items.meta, 'total_pages', 1) > 1},
    }


@app.get('/factory/work-items')
def factory_work_items():
    """List safe, local work-item metadata for the Workflow run launcher."""
    scenario_root = SCENARIO_ROOT.resolve()
    work_items = []
    if not scenario_root.is_dir():
        return {'scope': 'repository scenario fixtures', 'work_items': work_items}

    for item_dir in sorted(scenario_root.iterdir(), key=lambda path: path.name.lower()):
        try:
            resolved_dir = item_dir.resolve()
            if not resolved_dir.is_dir() or resolved_dir.parent != scenario_root:
                continue
            definition_path = (resolved_dir / 'work-item.json').resolve()
            if definition_path.parent != resolved_dir:
                continue
            definition = json.loads(definition_path.read_text(encoding='utf-8'))
        except (OSError, ValueError, TypeError):
            continue

        work_id = definition.get('id') if isinstance(definition, dict) else None
        if (not isinstance(work_id, str)
                or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,63}', work_id)
                or work_id != item_dir.name.upper()):
            continue

        raw_evidence = definition.get('evidence', {})
        raw_scenarios = raw_evidence.get('scenarios', {}) if isinstance(raw_evidence, dict) else {}
        scenarios = []
        if isinstance(raw_scenarios, dict):
            for scenario_id, scenario in sorted(raw_scenarios.items()):
                if (not isinstance(scenario_id, str)
                        or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]{0,63}', scenario_id)
                        or not isinstance(scenario, dict)):
                    continue
                scenarios.append({
                    'id': scenario_id,
                    'recommendation': str(scenario.get('recommendation', '')),
                    'reason': str(scenario.get('reason', '')),
                })

        criteria = definition.get('acceptance_criteria', [])
        work_items.append({
            'id': work_id,
            'title': str(definition.get('title', '')),
            'problem': str(definition.get('problem', '')),
            'acceptance_criteria': [item for item in criteria if isinstance(item, str)]
            if isinstance(criteria, list) else [],
            'scenarios': scenarios,
        })

    return {'scope': 'repository scenario fixtures', 'work_items': work_items}


@app.get('/factory/workflows/{workflow_id}')
def factory_workflow(workflow_id: str):
    workflow = registry['workflows'].get(workflow_id)
    if workflow is None:
        raise HTTPException(status_code=404, detail='Workflow definition not found')
    return {
        'id': workflow['id'],
        'name': workflow['name'],
        'description': workflow.get('description', ''),
        'steps': workflow.get('steps', []),
        'revision': registry['revision'],
    }


def factory_skill(skill_id: str):
    path = registry['skills'].get(skill_id)
    if path is None:
        return {'id': skill_id, 'description': 'Skill definition not found.', 'instructions': ''}

    content = path.read_text(encoding='utf-8')
    parts = content.split('---', 2)
    frontmatter = parts[1].splitlines() if len(parts) == 3 else []
    description = next(
        (line.split(':', 1)[1].strip().strip('"') for line in frontmatter
         if line.startswith('description:')),
        '',
    )
    instructions = parts[2].strip() if len(parts) == 3 else content.strip()
    return {'id': skill_id, 'description': description, 'instructions': instructions}


@app.get('/factory/agents/{agent_id}')
def factory_agent_definition(agent_id: str):
    agent = registry['agents'].get(agent_id)
    if agent is None:
        raise HTTPException(status_code=404, detail='Agent definition not found')

    return {
        'id': agent['id'],
        'name': agent['name'],
        'group': agent.get('group', ''),
        'summary': agent.get('summary', ''),
        'inputs': agent.get('inputs', ''),
        'outputs': agent.get('outputs', ''),
        'skills': [factory_skill(skill_id) for skill_id in agent.get('skills', [])],
        'instructions': agent.get('prompt', ''),
        'revision': registry['revision'],
        'source': 'Factory definition registry',
    }


@app.get('/factory/teams/{team_id}')
def factory_team_definition(team_id: str):
    team = registry['teams'].get(team_id)
    if team is None:
        raise HTTPException(status_code=404, detail='Team definition not found')

    members = []
    for member_id in team.get('members', []):
        agent = registry['agents'].get(member_id)
        if agent is not None:
            members.append({
                'id': agent['id'],
                'name': agent['name'],
                'group': agent.get('group', ''),
                'summary': agent.get('summary', ''),
            })

    return {
        'id': team['id'],
        'name': team['name'],
        'members': members,
        'instructions': team.get('prompt', ''),
        'revision': registry['revision'],
        'source': 'Factory definition registry',
    }

# 允許本機 agent-ui (localhost:3000) 跨域存取與 SSE 串流
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

if __name__ == "__main__":
    agent_os.serve(app="app:app", host="0.0.0.0", port=7777, reload=True)
