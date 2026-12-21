"""After docker compose up, run python apisix_local.py for each local APISIX node."""
import json
from pathlib import Path
import subprocess
import tempfile

from apisix import DEMO, build, read


ROOT = Path(__file__).resolve().parent
LOCAL = ROOT / ".local"


def main():
    config, version = build(DEMO, "local-1", {})
    if read(LOCAL / "apisix.yaml") != config:
        raise ValueError("local config drift")
    nodes = subprocess.check_output(["docker", "compose", "ps", "--all", "-q", "apisix"],
                                    cwd=ROOT, text=True).split()
    if not nodes:
        raise RuntimeError("no APISIX containers")
    cases = [{"host": DEMO[0]["host"], "path": "/agents/impact-analysis", "tokenEnv": "CHECK"}]
    with tempfile.TemporaryDirectory(dir=LOCAL) as directory:
        temp = Path(directory)
        (temp / "expected.json").write_text(json.dumps(version))
        (temp / "cases.json").write_text(json.dumps(cases))
        mounts = {ROOT / "apisix.py": "/check/apisix.py",
                  ROOT / "apisix_gate.py": "/check/apisix_gate.py",
                  LOCAL / "ca.pem": "/ca.pem",
                  LOCAL / "apisix.yaml": "/apisix.yaml", temp: "/input",
                  "agno-gw-local_payment": "/tokens"}
        args = [arg for src, target in mounts.items() for arg in ("-v", f"{src}:{target}:ro")]
        for node in nodes:
            subprocess.run(["docker", "run", "--rm", "--network", "container:" + node,
                            *args, "--entrypoint", "sh", "cletus/agno-agentos:3.2.1", "-ec",
                            'CHECK=$(cat /tokens/payment); export CHECK; '
                            'python /check/apisix_gate.py --expected /input/expected.json '
                            '--config /apisix.yaml --ca /ca.pem --cases /input/cases.json --local-negative'],
                           check=True)
            print(node[:12], version, "probe, denial and metadata passed")


if __name__ == "__main__":
    main()
