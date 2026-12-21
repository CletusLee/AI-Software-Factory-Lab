"""In-process tests at the trusted proxy boundary. Tokens here are synthetic."""
import asyncio
import os
import tempfile
import time

import httpx
import jwt

data = tempfile.TemporaryDirectory()
os.environ["GW_DATA"] = data.name
from provider import app
from provider_remote import run


async def gateway(scope, receive, send):
    req = httpx.Headers(scope["headers"])
    assert req.get("authorization") == "Bearer local"
    path = scope["path"]
    _, kind, name, *suffix = path.split("/")
    action = ["metadata", "invoke", "run.read", "run.cancel"][len(suffix)]
    now = int(time.time())
    claims = dict(iss="agno-control-plane", aud="knowledge", sub=req.get("subject", "test"),
                  iat=now, exp=now + 30, environment="uat", jti="fixture", correlationId="test",
                  consumerTenantId=req.get("tenant", "payment"), providerTenantId="knowledge",
                  workloadId="payment", publicationId=name, contractVersion="1", action=action,
                  componentId=name, componentKind=kind, path=path, method=scope["method"],
                  runId=suffix[1] if len(suffix)>1 else None, operationId=req.get("op"))
    req["authorization"] = "Bearer " + jwt.encode(claims, "0"*32)
    req["x-gw-source"] = req.get("source", "apisix")
    print(scope["method"], path)
    await app(dict(scope, headers=req.raw), receive, send)


async def test():
    from agno.utils import http
    client = httpx.AsyncClient(transport=httpx.ASGITransport(app=gateway), base_url="http://fixture")
    http._global_async_client = client
    path = "/agents/impact-analysis/runs"
    headers = {"authorization": "Bearer local", "op": "idempotent"}
    body = dict(message="test", stream="false", user_id="forged", session_id="forged")
    one = (await client.post(path, headers=headers, data=body)).json()
    assert one["user_id"] != "forged" and one["session_id"] != "forged"
    assert (await client.post(path, headers=headers, data=body)).json()["run_id"] == one["run_id"]
    body["message"] = "changed"
    assert (await client.post(path, headers=headers, data=body)).status_code == 409
    assert (await client.post(path, headers=headers, data={**body, "background": "true"})).status_code == 400
    assert (await client.post(path, headers=headers, files={"files": ("secret", b"x")})).status_code == 400
    assert (await client.post(path, headers=headers, data={**body, "knowledge_filters": "{}"})).status_code == 400
    assert (await client.get(path + "/" + one["run_id"] + "?session_id=x", headers=headers)).status_code == 403
    for field in ["tenant", "subject", "source"]:
        wrong = {**headers, field:"other"}
        runpath = path + "/" + one["run_id"]
        assert (await client.get(runpath, headers=wrong)).status_code in (403, 404)
        assert (await client.post(runpath + "/cancel", headers=wrong)).status_code in (403, 404)
    await run("local")


if __name__ == "__main__":
    asyncio.run(test())
