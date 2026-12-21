"""Run inside the isolated consumer container, using the real Agno Remote classes."""
import asyncio
import os
from pathlib import Path

os.environ["SSL_CERT_FILE"] = "/certs/ca.pem"

from agno.agent.remote import RemoteAgent
from agno.team.remote import RemoteTeam
from agno.utils.http import get_default_async_client
from agno.workflow.remote import RemoteWorkflow

URL = "https://knowledge.gw.test:9443"


async def run(token):
    # This process is exclusively a test consumer. Prevent the native shared HTTP
    # client following a redirect to a different resource or host.
    client = get_default_async_client()
    client.follow_redirects = False
    headers = {"Authorization": f"Bearer {token}"}
    for kind, name, cls in [
        ("agent", "impact-analysis", RemoteAgent),
        ("team", "analysis-team", RemoteTeam),
        ("workflow", "analysis-workflow", RemoteWorkflow),
    ]:
        remote = cls(URL, name)
        path = f"{URL}/{kind}s/{name}"
        # Remote.get_*_config takes no auth_token. Use its authenticated client
        # for metadata, and raw HTTP for the session-less read/cancel contract.
        meta = await getattr(remote.agentos_client, "aget_" + kind)(name, headers=headers)
        assert meta.id == name
        result = await remote.arun("test", stream=False, auth_token=token)
        assert result.content == "Analysis completed"
        lookup = f"{path}/runs/{result.run_id}"
        # The completion report is asynchronous. Only repeat the safe GET.
        for _ in range(10):
            read = await client.get(lookup, headers=headers)
            if read.status_code not in {403, 404}:
                break
            await asyncio.sleep(0.1)
        assert read.status_code == 200 and read.json()["run_id"] == result.run_id, read.status_code
        cancel = await client.post(lookup + "/cancel", headers=headers)
        assert cancel.status_code == 200, cancel.status_code
        events = [e async for e in remote.arun("test", stream=True, stream_events=True, auth_token=token)]
        assert any(getattr(e, "event", "").endswith("Completed") for e in events), [type(e).__name__ for e in events]
        multipart = await client.post(path + "/runs", headers=headers,
                                      files={"message": (None, "test"), "stream": (None, "false")})
        assert multipart.status_code == 200 and multipart.json()["run_id"]
        print(cls.__name__, "metadata, form, read, SSE, multipart OK, completed-run cancel HTTP",
              cancel.status_code)
    await client.aclose()


if __name__ == "__main__":
    asyncio.run(run(Path("/tokens/payment").read_text().strip()))
