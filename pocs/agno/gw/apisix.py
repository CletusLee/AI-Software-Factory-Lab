"""APISIX 3.15 standalone. Use JSON-compatible YAML for deterministic, dependency-free CI.

python apisix.py export apisix.yaml [--registry approved.json] [--base company.yaml]
python apisix.py check apisix.yaml [same options]
The trusted base is the reviewed non-managed document (no generated routes).
Every registry port represents a dedicated loopback mTLS egress in apisix-nginx.conf.
"""
import argparse
import hashlib
import json
import os
import re
import tempfile
from pathlib import Path

DEMO = [{"environment": "uat", "runtimeId": "knowledge",
         "host": "knowledge.gw.test", "egressPort": 19082}]
OPS = "ops.gw.test"
LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
PRE = """return function(conf, ctx)
  local h, err = ngx.req.get_headers()
  if err or ngx.var.request_uri ~= ngx.var.uri then return 400 end
  for k,v in pairs(h) do
    if type(v) ~= "string" or k:find("_",1,true) then return 400 end
  end
  local method, uri = ngx.req.get_method(), ngx.var.uri
  local kind, suffix = uri:match("^/([a-z]+)/([%w_%-].*)$")
  if kind ~= "agents" and kind ~= "teams" and kind ~= "workflows" then return 403 end
  local id = "[%w_%-]+"
  if method == "GET" then
    if not (suffix:match("^"..id.."$") or suffix:match("^"..id.."/runs/"..id.."$")) then return 403 end
  elseif method == "POST" then
    if not (suffix:match("^"..id.."/runs$") or suffix:match("^"..id.."/runs/"..id.."/cancel$")) then return 403 end
  else return 403 end
  ctx.original_auth = h.authorization
  for k,_ in pairs(h) do
    if k == "cookie" or k == "forwarded" or
       (k:sub(1,2) == "x-" and k ~= "x-execution-context" and k ~= "x-operation-id") then
      ngx.req.clear_header(k)
    end
  end
end"""
POST = """return function(conf, ctx)
  local auth = ngx.req.get_headers().authorization
  if type(auth) ~= "string" or auth == ctx.original_auth or
     not auth:match("^Bearer [%w_%-]+%.[%w_%-]+%.[%w_%-]+$") then return 503 end
  ngx.req.clear_header("X-Execution-Context")
  ngx.req.clear_header("X-Operation-Id")
end"""


def canonical(data):
    return json.dumps(data, sort_keys=True, separators=(",", ":"), allow_nan=False)


def route(entry):
    return {
        "id": f"gw-{entry['environment']}-{entry['runtimeId']}",
        "host": entry["host"],
        "uris": ["/agents/*", "/teams/*", "/workflows/*"],
        "methods": ["GET", "POST"],
        "priority": 100,
        "plugins": {
            "serverless-pre-function": {"phase": "rewrite", "functions": [PRE]},
            "limit-req": {"rate": 100, "burst": 200, "nodelay": True,
                          "key": "remote_addr", "rejected_code": 429},
            "forward-auth": {
                "uri": "http://127.0.0.1:19081/internal/v1/authorize",
                "request_method": "GET", "allow_degradation": False,
                "ssl_verify": True, "status_on_error": 503,
                "request_headers": ["Authorization", "X-Execution-Context", "X-Operation-Id"],
                "upstream_headers": ["Authorization"],
                "client_headers": ["Content-Type", "Cache-Control"],
            },
            "serverless-post-function": {"phase": "access", "functions": [POST]},
        },
        "upstream": {"type": "roundrobin", "scheme": "http", "retries": 0,
                     "timeout": {"connect": 3, "send": 60, "read": 300},
                     "nodes": {f"127.0.0.1:{entry['egressPort']}": 1}},
    }


def build(registry, revision, base):
    if not LABEL.fullmatch(revision) or not registry:
        raise ValueError("invalid revision or registry")
    hosts, ports, ids = {OPS}, set(), {"gw-version"}
    routes = []
    for entry in registry:
        host, port = entry["host"], entry["egressPort"]
        if (set(entry) != set(DEMO[0]) or len(host) > 253 or "." not in host
                or not all(LABEL.fullmatch(v) for v in [
                    *host.split("."), entry["environment"], entry["runtimeId"]])
                or host in hosts or type(port) is not int or not 19082 <= port <= 19999
                or port in ports):
            raise ValueError("invalid host, runtime or egress")
        item = route(entry)
        if item["id"] in ids or len(item["id"]) > 64:
            raise ValueError("duplicate or long route ID")
        hosts.add(host)
        ids.add(item["id"])
        ports.add(port)
        routes.append(item)
    routes.sort(key=lambda r: r["id"])
    if base.get("global_rules") or base.get("stream_routes"):
        raise ValueError("requires separate global/stream review")
    for existing in base.get("routes", []):
        names = existing.get("hosts", [existing.get("host")])
        if (not isinstance(names, list) or not names or
                ("hosts" in existing and "host" in existing) or
                existing.get("id") in ids or
                any(not h or "*" in h or h.lower().split(":", 1)[0].rstrip(".") in hosts
                    for h in names)):
            raise ValueError("ambiguous or overlapping company route")
    version = {"configRevision": revision,
               "configHash": hashlib.sha256(canonical(routes).encode()).hexdigest()}
    probe = """return function()
      if ngx.var.remote_addr ~= "127.0.0.1" or ngx.var.request_uri ~= "/__agno_gw/version"
        then return 403 end
      ngx.header["Cache-Control"] = "no-store"
      ngx.header["Content-Type"] = "application/json"
      return 200, '%s'
    end""" % canonical(version)
    routes.append({"id": "gw-version", "host": OPS, "uri": "/__agno_gw/version",
                   "methods": ["GET"], "plugins": {"serverless-pre-function": {
                       "phase": "rewrite", "functions": [probe]}}})
    return {**base, "routes": [*base.get("routes", []), *routes]}, version


def unique(pairs):
    data = dict(pairs)
    if len(data) != len(pairs):
        raise ValueError("duplicate key")
    return data


def read(path):
    data = path.read_text(encoding="utf-8")
    if not data.endswith("\n#END\n") or data.count("#END") != 1:
        raise ValueError("invalid #END")
    return json.loads(data[:-5], object_pairs_hook=unique)


def write(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        tmp = Path(file.name)
        file.write((canonical(data) + "\n#END\n").encode())
    try:
        if canonical(read(tmp)) != canonical(data):
            raise ValueError("roundtrip failed")
        tmp.chmod(0o644)
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["export", "check"])
    parser.add_argument("file", type=Path)
    parser.add_argument("--registry", type=Path)
    parser.add_argument("--base", type=Path)
    parser.add_argument("--revision", default="local-1")
    args = parser.parse_args()
    registry = json.loads(args.registry.read_text(), object_pairs_hook=unique) if args.registry else DEMO
    data, version = build(registry, args.revision, read(args.base) if args.base else {})
    if args.action == "export":
        write(args.file, data)
    if canonical(read(args.file)) != canonical(data):
        raise ValueError("managed or company drift")
    print(canonical(version))


if __name__ == "__main__":
    main()
