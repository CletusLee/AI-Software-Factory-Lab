"""Repeatable GW checks. Only run against the disposable agno-gw-local project."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import json
import os
import subprocess
import sys
import time
from apisix import DEMO, build

ROOT = Path(__file__).resolve().parent


def compose(*args, capture=False):
    return subprocess.run(["docker", "compose", *args], cwd=ROOT, check=True, text=True,
                          stdout=subprocess.PIPE if capture else None, timeout=120).stdout


def python(*args):
    subprocess.run([sys.executable, *args], cwd=ROOT, check=True)


def evidence(result):
    _, version = build(DEMO, "local-1", {})
    fingerprint = hashlib.sha256()
    for name in ("compose.yaml", "apisix-config.yaml", "apisix-nginx.conf"):
        fingerprint.update(hashlib.sha256((ROOT / name).read_bytes()).digest())
    data = dict(version, runtimeId=os.getenv("GW_PROVIDER_RUNTIME_ID", "knowledge"),
                runtimeRevision=int(os.getenv("GW_RUNTIME_REVISION", "1")),
                networkHash=fingerprint.hexdigest(), result=result,
                checkedAt=datetime.now(timezone.utc).isoformat())
    temp = ROOT / ".local/evidence.tmp"
    temp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    temp.replace(ROOT / ".local/evidence.json")


def count():
    code = ("import sqlite3; print(sqlite3.connect('file:/data/ownership.sqlite?mode=ro',"
            "uri=True).execute('SELECT COUNT(*) FROM runs').fetchone()[0])")
    return int(compose("exec", "-T", "native", "python", "-c", code, capture=True))


def checked(label, expected, *args):
    before = count()
    compose(*args)
    actual = count() - before
    if actual != expected:
        raise RuntimeError(f"{label}: expected {expected} new Provider runs, got {actual}")
    print(f"{label}: {actual} new Provider runs", flush=True)


if __name__ == "__main__":
    python("prepare.py")
    evidence("pending")
    python("apisix_test.py")
    action = "check" if (ROOT / ".local/apisix.yaml").exists() else "export"
    python("apisix.py", action, ".local/apisix.yaml")
    compose("up", "-d")
    # Wait on the actual gateway path, never retry a business POST.
    for attempt in range(45):
        result = compose("exec", "-T", "consumer", "node", "-e",
                         "fetch('https://knowledge.gw.test:9443/agents/impact-analysis',"
                         "{headers:{Authorization:'Bearer '+require('fs').readFileSync('/tokens/payment','utf8').trim()}})"
                         ".then(r=>console.log(r.status)).catch(()=>console.log('unavailable'))", capture=True)
        if result.strip() == "200":
            break
        time.sleep(1)
    else:
        raise RuntimeError("gateway did not become ready")
    compose("exec", "-T", "-e", "GW_TEST_DB=1", "control", "node", "--test", "policy.test.mjs")
    python("apisix_local.py")
    checked("network", 0, "exec", "-T", "consumer", "node", "/network.mjs")
    checked("policy + revocation", 5, "exec", "-T", "control", "node", "verify.mjs")
    checked("management + delegation", 3, "run", "--rm", "--no-deps", "ui-test")
    checked("UI Session", 1, "run", "--rm", "--no-deps", "session-test")
    checked("Remote", 9, "exec", "-T", "remote", "python", "/provider_remote.py")
    python("faults.py")
    python("apisix_local.py")
    evidence("passed")
