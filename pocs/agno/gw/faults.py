"""Run python faults.py only against the disposable, initialized GW Compose stack.

Exercise a valid payment metadata request through both outages. Reuse the same
containers on recovery to avoid re-running Vault provisioning or resetting policy.
"""
from contextlib import contextmanager
from pathlib import Path
import subprocess
import time

ROOT = Path(__file__).resolve().parent
REQUEST = """
import {readFileSync} from 'node:fs'
const token = readFileSync('/tokens/payment', 'utf8').trim()
try {
  const result = await fetch('https://knowledge.gw.test:9443/agents/impact-analysis', {
    headers: {Authorization: 'Bearer ' + token},
    redirect: 'error', signal: AbortSignal.timeout(7000)
  })
  if (result.status === 200 && (await result.json()).id !== 'impact-analysis') {
    throw new Error('wrong metadata')
  }
  if (result.headers.get('cache-control') !== 'no-store') throw new Error('cacheable')
  console.log(result.status)
} catch (error) {
  if (error.cause?.code !== 'ECONNREFUSED') throw error
  console.log('refused')
}
"""


def compose(*args, data=None):
    return subprocess.run(["docker", "compose", *args], cwd=ROOT, check=True,
                          input=data, text=True, stdout=subprocess.PIPE, timeout=45).stdout.strip()


def status():
    return compose("exec", "-T", "consumer", "node", "--input-type=module", "-", data=REQUEST)


def expect(expected):
    actual = status()
    if actual != expected:
        raise RuntimeError(f"metadata returned {actual}, expected {expected}")
    print(f"payment metadata {actual}", flush=True)


@contextmanager
def offline(service):
    container = compose("ps", "--status", "running", "--quiet", service)
    if not container or len(container.splitlines()) != 1:
        raise RuntimeError(f"expected one running {service} container")
    try:
        compose("stop", "--timeout", "3", service)
        yield
    finally:
        subprocess.run(["docker", "start", container], cwd=ROOT, check=True, timeout=45,
                       stdout=subprocess.DEVNULL)
        deadline = time.monotonic() + 45
        while status() != "200":
            if time.monotonic() >= deadline:
                raise RuntimeError(f"{service} recovery check failed")
            time.sleep(1)
        print(f"{service} recovered, payment metadata 200", flush=True)


def main():
    expect("200")
    with offline("control"):
        expect("503")
    with offline("edge"):
        expect("refused")
        try:
            compose("stop", "--timeout", "3", "apisix")
            if compose("ps", "--status", "running", "--quiet", "apisix"):
                raise RuntimeError("APISIX still running")
            print(compose("exec", "-T", "control", "node", "verify.mjs", "probe"), flush=True)
        finally:
            compose("start", "apisix")


if __name__ == "__main__":
    main()
