"""Run inside each gateway network namespace as a one-shot CI check.

Provide --expected as the trusted JSON printed by apisix.py export, --ca as
the edge CA bundle and --cases as a reviewed JSON list, one per managed Host:
[{"host":"knowledge.gw.test","path":"/agents/impact","tokenEnv":"GW_CHECK"}]
Use a dedicated, autonomous read credential injected at check time. Add entries
{"host":"other.example","path":"/health","status":200,"port":443} for company
routes. CI must require success on every node. No credentials in artifacts.
"""
import argparse
from http.client import HTTPConnection, HTTPSConnection
import json
import os
from pathlib import Path
import socket
import ssl

from apisix import OPS, read


class LocalTLS(HTTPSConnection):
    """Pin TCP to this node, retaining the DNS name for SNI and verification."""

    def connect(self):
        raw = socket.create_connection(("127.0.0.1", self.port), self.timeout)
        self.sock = self._context.wrap_socket(raw, server_hostname=self.host)


def get(client, path, headers):
    try:
        client.request("GET", path, headers=headers)
        response = client.getresponse()
        return response.status, response.getheader("Cache-Control"), response.read(65536)
    finally:
        client.close()


def negative_cases(host, port, context, path):
    for uri in (path + "?extra=1", path + "/", path.replace("/", "//", 1),
                "/agents/.." + path, path.replace("a", "%61", 1),
                path + "/runs/run/continue", "/sessions", "/__agno_gw/version"):
        if get(LocalTLS(host, port, context=context, timeout=5), uri, {})[0] not in (400, 403, 404):
            raise ValueError("unexpected ambiguous or restricted path status")
    for name in ("Authorization", "X-Operation-Id", "X-Execution-Context", "X-User-Id"):
        client = LocalTLS(host, port, context=context, timeout=5)
        try:
            client.putrequest("GET", path)
            client.putheader(name, "one")
            client.putheader(name, "two")
            client.endheaders()
            if client.getresponse().status != 400:
                raise ValueError("unexpected duplicate header status")
        finally:
            client.close()


def check(expected, routes, cases, context, request=get, *, local_negative=False):
    status, cache, body = request(HTTPConnection("127.0.0.1", 9080, timeout=5),
                                  "/__agno_gw/version", {"Host": OPS})
    if status != 200 or cache != "no-store" or json.loads(body) != expected:
        raise ValueError("node revision or hash mismatch")
    managed = {r["host"] for r in routes if "forward-auth" in r.get("plugins", {})
               and str(r.get("id", "")).startswith("gw-")}
    if not managed or managed != {c["host"] for c in cases if "tokenEnv" in c}:
        raise ValueError("incomplete managed coverage")
    other_hosts = {host for r in routes if r.get("id") != "gw-version"
                   for host in r.get("hosts", [r.get("host")])} - managed
    if other_hosts != {c["host"] for c in cases if "status" in c}:
        raise ValueError("incomplete company coverage")
    for case in cases:
        host, path = case["host"], case["path"]
        port = case.get("port", 9443)
        client = LocalTLS(host, port, context=context, timeout=5)
        if host in other_hosts:
            if request(client, path, {})[0] != case["status"]:
                raise ValueError("company route regression")
            continue
        if request(client, path, {})[0] not in (401, 403):
            raise ValueError("unexpected unauthenticated status")
        token = os.environ[case["tokenEnv"]]
        status, cache, body = request(LocalTLS(host, port, context=context, timeout=5),
                                      path, {"Authorization": "Bearer " + token})
        directives = {v.strip().lower() for v in (cache or "").split(",")}
        if status != 200 or "no-store" not in directives or json.loads(body).get("id") != path.split("/")[-1]:
            raise ValueError("metadata check failed")
        if local_negative:
            negative_cases(host, port, context, path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("expected", "ca", "cases", "config"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--local-negative", action="store_true")
    args = parser.parse_args()
    cases = json.loads(args.cases.read_bytes())
    context = ssl.create_default_context(cafile=args.ca)
    check(json.loads(args.expected.read_bytes()), read(args.config)["routes"], cases, context,
          local_negative=args.local_negative)
