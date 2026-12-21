"""Closed, deterministic AgentOS fixture. Never mount private tools or credentials."""
import os
from pathlib import Path

from agno.agent import Agent
from agno.db.sqlite import SqliteDb
from agno.models.base import Model
from agno.models.response import ModelResponse
from agno.os import AgentOS
from agno.team import Team
from agno.workflow.step import Step
from agno.workflow.workflow import Workflow


class FixtureModel(Model):
    def invoke(self, *args, **kwargs):
        return ModelResponse(role="assistant", content="Analysis completed")

    async def ainvoke(self, *args, **kwargs):
        return self.invoke()

    def invoke_stream(self, *args, **kwargs):
        yield self.invoke()

    async def ainvoke_stream(self, *args, **kwargs):
        yield self.invoke()

    def _parse_provider_response(self, response, *args, **kwargs):
        return response

    _parse_provider_response_delta = _parse_provider_response


def build(data: Path):
    if os.getenv("OS_SECURITY_KEY"):
        raise RuntimeError("Managed entry cannot use OS_SECURITY_KEY")
    db = SqliteDb(db_file=str(data / "sessions.sqlite"))
    model = FixtureModel(id="fixture", name="Fixture", provider="local")

    def analyst(name):
        return Agent(id=name, name=name, model=model, telemetry=False, db=db)

    team = Team(id="analysis-team", name="Analysis", members=[analyst("member")],
                model=model, db=db, telemetry=False)
    workflow = Workflow(id="analysis-workflow", name="Analysis workflow", db=db,
                        steps=[Step(name="Analyze", agent=analyst("step"))], telemetry=False)
    return AgentOS(agents=[analyst("impact-analysis"), analyst("regression-test")],
                   teams=[team], workflows=[workflow], auto_provision_dbs=False,
                   tracing=False, telemetry=False).get_app()
