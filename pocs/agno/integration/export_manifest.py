"""Export Factory definitions as a versioned Metadata Manifest v1 JSON snapshot."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from integration.registry import load


def _parse_skill(skill_id: str, skill_path: Path) -> dict[str, Any]:
    content = skill_path.read_text(encoding='utf-8')
    parts = content.split('---', 2)
    frontmatter = parts[1].splitlines() if len(parts) == 3 else []
    description = next(
        (
            line.split(':', 1)[1].strip().strip('"')
            for line in frontmatter
            if line.startswith('description:')
        ),
        '',
    )
    instructions = parts[2].strip() if len(parts) == 3 else content.strip()
    return {
        'id': skill_id,
        'description': description,
        'instructions': instructions,
    }


def export_manifest(
    root: Path | None = None,
    *,
    deployment_id: str = 'agno-factory-local',
    os_id: str | None = None,
    agno_version: str = '3.2.1',
    generated_at: str | None = None,
) -> dict[str, Any]:
    """Build a schema_version 1.0 manifest dictionary from Factory definitions."""
    registry = load(root)
    timestamp = generated_at or datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    agents = []
    for agent_id in sorted(registry['agents']):
        agent = registry['agents'][agent_id]
        agents.append({
            'id': agent['id'],
            'name': agent.get('name', agent['id']),
            'group': agent.get('group', ''),
            'summary': agent.get('summary', ''),
            'inputs': agent.get('inputs', ''),
            'outputs': agent.get('outputs', ''),
            'instructions': agent.get('prompt', ''),
            'skills': list(agent.get('skills', [])),
        })

    teams = []
    for team_id in sorted(registry['teams']):
        team = registry['teams'][team_id]
        teams.append({
            'id': team['id'],
            'name': team.get('name', team['id']),
            'instructions': team.get('prompt', ''),
            'members': list(team.get('members', [])),
        })

    workflows = []
    for workflow_id in sorted(registry['workflows']):
        workflow = registry['workflows'][workflow_id]
        workflows.append({
            'id': workflow['id'],
            'name': workflow.get('name', workflow['id']),
            'description': workflow.get('description', ''),
            'steps': workflow.get('steps', []),
        })

    skills = []
    for skill_id in sorted(registry['skills']):
        skill_data = _parse_skill(skill_id, registry['skills'][skill_id])
        skill_data['agents'] = sorted(
            agent['id']
            for agent in registry['agents'].values()
            if skill_id in agent.get('skills', [])
        )
        skills.append(skill_data)

    target: dict[str, str] = {'agno_version': agno_version}
    if os_id:
        target['os_id'] = os_id

    return {
        'schema_version': '1.0',
        'deployment_id': deployment_id,
        'revision': registry['revision'],
        'generated_at': timestamp,
        'target': target,
        'agents': agents,
        'teams': teams,
        'workflows': workflows,
        'skills': skills,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description='Export Factory definitions to Metadata Manifest v1 JSON.'
    )
    parser.add_argument('--definitions', type=Path, default=None, help='Path to definitions directory')
    parser.add_argument('--deployment-id', default='agno-factory-local', help='Target deployment identifier')
    parser.add_argument('--os-id', default=None, help='Optional AgentOS os_id hint')
    parser.add_argument('--agno-version', default='3.2.1', help='Target Agno version')
    parser.add_argument('--output', type=Path, required=True, help='Output JSON file path')
    args = parser.parse_args()

    manifest = export_manifest(
        args.definitions,
        deployment_id=args.deployment_id,
        os_id=args.os_id,
        agno_version=args.agno_version,
    )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f"Exported manifest {manifest['revision']} ({len(manifest['agents'])} agents, {len(manifest['teams'])} teams, {len(manifest['workflows'])} workflows, {len(manifest['skills'])} skills) -> {args.output}")


if __name__ == '__main__':
    main()
