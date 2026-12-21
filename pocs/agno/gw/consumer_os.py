"""Disposable payment AgentOS: a local workflow calls a remote AgentOS agent."""
from pathlib import Path

from agno.agent.remote import RemoteAgent
from agno.db.sqlite import SqliteDb
from agno.os import AgentOS
from agno.utils.http import get_default_async_client
from agno.workflow.step import Step
from agno.workflow.types import HumanReview, OnError, StepInput, StepOutput
from agno.workflow.workflow import Workflow


async def invoke_remote(step_input: StepInput) -> StepOutput:
    # No redirects, no retries and no propagation of browser credentials.
    get_default_async_client().follow_redirects = False
    token = Path('/tokens/payment').read_text().strip()
    remote = RemoteAgent('https://knowledge.gw.test:9443', 'impact-analysis')
    try:
        result = await remote.arun('two-agentos-fixture', stream=False, auth_token=token)
        if getattr(result.status, 'value', result.status) != 'COMPLETED':
            raise RuntimeError('remote run did not complete')
        return StepOutput(content=result.content)
    except Exception:
        # Do not expose the upstream exception or workload token to callers.
        raise RuntimeError('remote invocation denied or unavailable') from None


db = SqliteDb(db_file='/tmp/consumer-agentos.sqlite')
workflow = Workflow(id='payment-review', name='Payment review', db=db,
                    steps=[Step(name='Remote impact analysis', executor=invoke_remote,
                                max_retries=0, human_review=HumanReview(on_error=OnError.fail))], telemetry=False)
app = AgentOS(workflows=[workflow], auto_provision_dbs=False,
              tracing=False, telemetry=False).get_app()
