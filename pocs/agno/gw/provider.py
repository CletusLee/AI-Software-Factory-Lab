"""Loopback-only half of the Provider. The colocated TLS proxy verifies RS256."""
import hashlib
import json
import os
import re
import sqlite3
import time
import uuid
from pathlib import Path
from urllib.parse import urlencode

import jwt
from python_multipart.exceptions import MultipartParseError
from starlette.exceptions import HTTPException
from starlette.formparsers import MultiPartException
from starlette.requests import Request
from starlette.responses import JSONResponse

from provider_demo import build

DATA = Path(os.getenv("GW_DATA", "/data"))
NATIVE = build(DATA)
COMPONENTS = {"agents": {"impact-analysis", "regression-test"},
              "teams": {"analysis-team"}, "workflows": {"analysis-workflow"}}
ROUTE = re.compile(r"/(agents|teams|workflows)/([\w-]+)(?:/runs(?:/([\w-]+)(/cancel)?)?)?", re.ASCII)


def db():
    return sqlite3.connect(DATA / "ownership.sqlite")


with db() as conn:
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS operations (
            scope TEXT PRIMARY KEY, digest TEXT NOT NULL, run TEXT
        );
        CREATE TABLE IF NOT EXISTS runs (
            run TEXT PRIMARY KEY, owner TEXT NOT NULL, session TEXT NOT NULL
        );
    """)
conn.close()


def digest(*args):
    return hashlib.sha256(json.dumps(args, separators=(",", ":")).encode()).hexdigest()


def check(condition, status=403):
    if not condition:
        raise HTTPException(status)


def authorize(request):
    check(request.client and request.client.host == "127.0.0.1")
    headers = request.headers
    check(len(headers.getlist("authorization")) == len(headers.getlist("x-gw-source")) == 1, 401)
    scheme, _, token = headers["authorization"].partition(" ")
    check(scheme == "Bearer", 401)
    # Only accept the JWT already verified by the isolated, mTLS-authenticated sidecar.
    c = jwt.decode(token, options={"verify_signature": False})
    required = ["sub", "jti", "correlationId", "action"]
    check(all(isinstance(c.get(k), str) and c[k] for k in required), 401)
    check(c["iss"] == "agno-control-plane" and c["aud"] == "knowledge"
          and c["environment"] == "uat", 401)
    check(type(c["iat"]) is type(c["exp"]) is int
          and c["iat"] <= time.time() < c["exp"] <= c["iat"] + 60, 401)
    path, method = c["path"], request.method
    check(request.scope["raw_path"] == path.encode() and request.scope["path"] == path
          and not request.scope["query_string"] and c["method"] == method)
    management = c["action"] in {"probe", "workspace"}
    check(headers["x-gw-source"] == ("management" if management else "apisix"))
    if c["action"] == "probe":
        check(method == "GET" and path in {"/health", "/info", "/config"})
        return c, "probe"
    match = ROUTE.fullmatch(path)
    check(match)
    kind, component, run, cancel = match.groups()
    check(component in COMPONENTS[kind] and c["componentKind"] == kind
          and c["componentId"] == component and c.get("runId") == run)
    check(c["providerTenantId"] == "knowledge" and c["consumerTenantId"])
    action = ("run.cancel" if cancel else "run.read" if run else
              "invoke" if path.endswith("/runs") else "metadata")
    check(method == ("GET" if action in {"metadata", "run.read"} else "POST"))
    if management:
        check(c["tenantId"] == c["consumerTenantId"] == "knowledge")
    else:
        check(c["action"] == action and c["workloadId"] and c["publicationId"]
              and c["contractVersion"])
    return c, action


def response(data, status=200):
    return JSONResponse(data, status, headers={"Cache-Control": "no-store"})


async def dispatch(request, c, action, send):
    if action == "probe":
        # Do not disclose global configuration or other tenants' resources.
        result = {"/health": {"status": "ok"}, "/info": {"id": "knowledge"},
                  "/config": {"id": "knowledge"}}[c["path"]]
        return response(result)
    if action == "metadata":
        return response({"id": c["componentId"], "name": c["componentId"]})

    owner = digest(c["environment"], c["consumerTenantId"], c["sub"], c.get("workloadId"),
                   c.get("consumerRuntimeId"), c.get("parentRunId"), c.get("workflowId"),
                   c.get("stepId"), c.get("publicationId"), c.get("contractVersion"),
                   c["componentKind"], c["componentId"])
    body = b""
    query = b""
    op = None
    stream = False
    if action == "invoke":
        length = request.headers.get("content-length", "")
        check(length.isdigit() and len(length) <= 7 and int(length) <= 1024 * 1024, 413)
        check(request.headers.get("content-type", "").split(";")[0] in
              {"multipart/form-data", "application/x-www-form-urlencoded"}, 415)
        async with request.form(max_files=0, max_fields=8) as form:
            # Fixture has no file parser, external tools or private data. Rebuild a
            # canonical form so no ambiguous client fields reach the native parser.
            check(len(form.multi_items()) == len(form) and set(form) <= {
                "message", "stream", "user_id", "session_id", "background", "stream_events"
            }, 400)
            check(form.get("message") and form.get("stream", "true").lower() in {"true", "false"}
                  and form.get("background", "false").lower() == "false"
                  and form.get("stream_events", "false").lower() in {"true", "false"}, 400)
            stream = form.get("stream", "true").lower() == "true"
            session = str(uuid.uuid4())
            body = urlencode({"message": form["message"], "user_id": owner, "session_id": session,
                              "stream": str(stream).lower(),
                              "stream_events": form.get("stream_events", "false")}).encode()
            check(not c.get("sideEffects") or c.get("operationId"))
            if c.get("operationId"):
                op = digest(owner, c["operationId"])
                fingerprint = digest(form["message"], stream, form.get("stream_events", "false"))
                with db() as conn:
                    if not conn.execute("INSERT OR IGNORE INTO operations VALUES(?,?,NULL)",
                                        (op, fingerprint)).rowcount:
                        previous, run = conn.execute(
                            "SELECT digest,run FROM operations WHERE scope=?", (op,)).fetchone()
                        check(previous == fingerprint, 409)
                        return response({"run_id": run, "duplicate": True}, 200 if run else 202)
    else:
        with db() as conn:
            row = conn.execute("SELECT session FROM runs WHERE run=? AND owner=?",
                               (c["runId"], owner)).fetchone()
        check(row, 404)
        query = urlencode({"session_id": row[0]}).encode()

    headers = [(b"content-type", b"application/x-www-form-urlencoded"),
               (b"content-length", str(len(body)).encode()), (b"host", b"localhost")]
    scope = dict(request.scope, headers=headers, query_string=query)
    pending = True

    async def receive():
        nonlocal pending
        if pending:
            pending = False
            return {"type": "http.request", "body": body}
        while True:
            if (await request.receive())["type"] == "http.disconnect":
                return {"type": "http.disconnect"}

    first = bytearray()
    capture = action == "invoke"

    async def forward(event):
        nonlocal capture
        if event["type"] == "http.response.start":
            capture &= event["status"] == 200
            event["headers"] = [(k, v) for k, v in event["headers"]
                                if k in {b"content-type", b"content-length"}]
            event["headers"].append((b"cache-control", b"no-store"))
        elif capture and event["type"] == "http.response.body":
            first.extend(event.get("body", b""))
            if (stream and b"\n\n" in first) or not event.get("more_body"):
                data = next(line[5:] for line in first.splitlines() if line.startswith(b"data:")) if stream else first
                result = json.loads(data)
                run = result["run_id"]
                if result["session_id"] != session:
                    raise RuntimeError("Native session mismatch")
                with db() as conn:
                    conn.execute("INSERT INTO runs VALUES(?,?,?)", (run, owner, session))
                    if op:
                        conn.execute("UPDATE operations SET run=? WHERE scope=?", (run, op))
                print(json.dumps({"correlationId": c["correlationId"], "runId": run,
                                  "parentRunId": c.get("parentRunId"), "owner": owner,
                                  "action": action, "at": int(time.time())}), flush=True)
                capture = False
        await send(event)

    await NATIVE(scope, receive, forward)


async def app(scope, receive, send):
    if scope["type"] == "lifespan":
        return await NATIVE(scope, receive, send)
    if scope["type"] != "http":
        return await send({"type": "websocket.close"})
    request = Request(scope, receive)
    try:
        claims, action = authorize(request)
    except (KeyError, AttributeError, TypeError, jwt.InvalidTokenError):
        result = response({"code": "unauthorized"}, 401)
    except HTTPException as error:
        result = response({"code": "denied"}, error.status_code)
    else:
        try:
            result = await dispatch(request, claims, action, send)
        except (MultiPartException, MultipartParseError):
            result = response({"code": "invalid_form", "correlationId": claims["correlationId"]}, 400)
        except HTTPException as error:
            result = response({"code": "denied", "correlationId": claims["correlationId"]}, error.status_code)
    if result:
        await result(scope, receive, send)
