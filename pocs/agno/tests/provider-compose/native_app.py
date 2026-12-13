"""Pure native Agno AgentOS app (zero /factory/* routes or custom middleware) for PROV-05 testing."""

import os

from agno.agent import Agent
from agno.db.postgres import PostgresDb
from agno.models.openai import OpenAIChat
from agno.os import AgentOS
from agno.team import Team
from agno.workflow import Step, Workflow


def make_model() -> OpenAIChat:
    return OpenAIChat(
        id=os.getenv("MODEL_ID", "fixed-reply"),
        api_key=os.getenv("OPENAI_API_KEY"),
        base_url=os.getenv("OPENAI_BASE_URL"),
    )


db = PostgresDb(
    db_url=os.getenv("DATABASE_URL"),
    db_schema=os.getenv("AGENTOS_DB_SCHEMA"),
)

writer = Agent(
    id="writer",
    name="Writer",
    role="Drafts concise technical notes.",
    model=make_model(),
    db=db,
    instructions=["Respond with one concise sentence."],
    markdown=True,
)

editors = Team(
    id="editors",
    name="Editors",
    members=[writer],
    model=make_model(),
    db=db,
    instructions=["Review the draft concisely."],
)

draft = Workflow(
    id="draft",
    name="Draft Workflow",
    description="Pure native Agno workflow without /factory/* endpoints.",
    db=db,
    steps=[
        Step(name="Compose", agent=writer),
        Step(name="Editorial Review", team=editors),
    ],
)

cors_origin = os.getenv("CORS_ORIGIN", "http://127.0.0.1:3000")

agent_os = AgentOS(
    id=os.getenv("AGENTOS_ID", "native-os"),
    version=os.getenv("AGENTOS_VERSION"),
    db=db,
    agents=[writer],
    teams=[editors],
    workflows=[draft],
    telemetry=False,
    cors_allowed_origins=[cors_origin],
)

app = agent_os.get_app()
