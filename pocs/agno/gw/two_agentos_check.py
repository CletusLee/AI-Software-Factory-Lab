"""Two AgentOS live check; only run against the disposable agno-gw-local stack."""
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import time

ROOT = Path(__file__).resolve().parent
BASE = ['docker', 'compose', '-f', 'compose.yaml', '-f', 'compose.two-agentos.yaml']


def compose(*args, data=None):
    return subprocess.run(BASE + list(args), cwd=ROOT, input=data, text=True,
                          stdout=subprocess.PIPE, check=True, timeout=90).stdout.strip()


def registry():
    return json.loads(compose('exec', '-T', 'control', 'node', 'registry.mjs', 'show'))


def apply(snapshot):
    return compose('exec', '-T', 'control', 'node', 'registry.mjs', 'apply',
                   data=json.dumps(snapshot))


def count():
    code = ("import sqlite3; print(sqlite3.connect('file:/data/ownership.sqlite?mode=ro',"
            "uri=True).execute('SELECT COUNT(*) FROM runs').fetchone()[0])")
    return int(compose('exec', '-T', 'native', 'python', '-c', code))


def metadata(workload):
    code = """const fs = require('fs');
const token = fs.readFileSync('/tokens/' + process.argv[1], 'utf8').trim();
fetch('https://knowledge.gw.test:9443/agents/impact-analysis',
  {headers:{Authorization:'Bearer '+token}, redirect:'error', signal:AbortSignal.timeout(8000)})
  .then(r=>console.log(r.status)).catch(()=>process.exit(1));"""
    return int(compose('exec', '-T', 'control', 'node', '-e', code, workload))


def denied_invoke():
    code = """const fs = require('fs');
const token = fs.readFileSync('/tokens/payment', 'utf8').trim();
fetch('https://knowledge.gw.test:9443/agents/impact-analysis/runs',
  {method:'POST', headers:{Authorization:'Bearer '+token},
   body:new URLSearchParams({message:'fixture',stream:'false'}),
   redirect:'error',signal:AbortSignal.timeout(8000)})
  .then(r=>console.log(r.status)).catch(()=>process.exit(1));"""
    return int(compose('exec', '-T', 'control', 'node', '-e', code))


def invoke(expectation):
    return json.loads(compose('exec', '-T', 'consumer-os', 'python',
                              '/gw/consumer_os_request.py', expectation))


def record(label, **values):
    row = {'case': label, **values}
    results.append(row)
    print(json.dumps(row, ensure_ascii=False), flush=True)


results = []
if __name__ == '__main__':
    compose('up', '-d', '--no-deps', 'consumer-os')
    for _ in range(30):
        ready = subprocess.run(BASE + ['exec', '-T', 'consumer-os', 'python', '-c',
                                "import httpx; httpx.get('http://127.0.0.1:8001/health', timeout=1).raise_for_status()"],
                               cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if ready.returncode == 0:
            break
        time.sleep(1)
    else:
        raise RuntimeError('consumer AgentOS did not become ready')

    original = registry()
    grant = next(g for g in original['subscriptions'] if g['consumerTenantId'] == 'payment'
                 and g['publicationId'] == 'impact-analysis')
    if grant.get('disabled'):
        raise RuntimeError('payment subscription must initially be enabled')
    assert metadata('payment') == metadata('insurance') == 200
    before = count()
    allow = invoke('allow')
    assert count() - before == 1
    record('allow', revision=original['revision'], workflow=allow, provider_new_runs=1)

    disabled = json.loads(json.dumps(original))
    disabled['revision'] += 1
    next(g for g in disabled['subscriptions'] if g['consumerTenantId'] == 'payment'
         and g['publicationId'] == 'impact-analysis')['disabled'] = True
    apply(disabled)
    try:
        payment, insurance = metadata('payment'), metadata('insurance')
        assert (payment, insurance) == (403, 200), (payment, insurance)
        before = count()
        post_status = denied_invoke()
        assert post_status == 403, post_status
        denied = invoke('deny')
        assert count() - before == 0
        record('revoked', revision=disabled['revision'], payment_metadata=payment,
               payment_invoke=post_status, insurance_metadata=insurance,
               workflow=denied, provider_new_runs=0)
    finally:
        current = registry()
        if current['revision'] != disabled['revision']:
            raise RuntimeError('policy changed concurrently; refusing to overwrite it')
        original['revision'] = current['revision'] + 1
        apply(original)

    assert metadata('payment') == 200
    before = count()
    restored = invoke('allow')
    assert count() - before == 1
    record('restored', revision=original['revision'], workflow=restored, provider_new_runs=1)
    output = {'checkedAt': datetime.now(timezone.utc).isoformat(),
              'scope': 'gateway registry snapshot; not Versioned UI synchronization',
              'results': results}
    (ROOT / '.local/two-agentos-results.json').write_text(json.dumps(output, indent=2), encoding='utf-8')
    print('PASS: two AgentOS instances, live revoke and restore', flush=True)
