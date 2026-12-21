"""Disposable trusted workflow driver. No browser credentials or public endpoints."""
import json
from datetime import datetime, timezone
from uuid import uuid4

from two_agentos_check import ROOT, apply, compose, count, metadata, registry

# The disposable runner supplies the parent, not the HTTP caller. Never log
# this pipe: the test worker receives only its own identity and bound proof.
PROOF = """
import {policy, pool, host, digest, token, target} from './fixture.mjs'
import {randomUUID} from 'node:crypto'
const [parentRunId, expected] = process.argv.slice(1)
const operationId = randomUUID()
const context = await policy.context({...target, workloadId:'worker',subject:'developer',
  publicationId:'impact-analysis',parentRunId,operationId})
const worker = token('worker')
try {
  await policy.reserve({host, method:'POST', path:'/agents/impact-analysis/runs',
    authorization:'Bearer '+worker, context, operationId, inputDigest:digest('two-agentos-fixture')})
  if(expected!=='200') throw Error('unexpected admission')
} catch(e) {
  if (String(e.status)!==expected) throw Error('unexpected reserve status '+e.status)
}
await pool.end()
process.stdout.write(JSON.stringify({worker,context,operationId}))
"""

# Use the same consumer AgentOS ASGI application and real RemoteAgent.
# The HTTP hook is private to this one-shot test process.
WORKFLOW = """
import asyncio, json, sys, httpx
from consumer_os import app, get_default_async_client
async def run():
    proof = json.load(sys.stdin)
    expected = int(sys.argv[1])
    statuses = []
    async def sign(req):
        assert str(req.url) == 'https://knowledge.gw.test:9443/agents/impact-analysis/runs'
        req.headers.update({'Authorization':'Bearer '+proof['worker'],
                            'X-Execution-Context':proof['context'],
                            'X-Operation-Id':proof['operationId']})
    async def observe(resp):
        statuses.append(resp.status_code)
    client = get_default_async_client()
    client.event_hooks = {'request':[sign], 'response':[observe]}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),base_url='http://test') as os:
        res = await os.post('/workflows/payment-review/runs',data={'message':'fixture','stream':'false'})
    assert statuses == [expected], statuses
    assert res.status_code == (200 if expected==200 else 500), res.status_code
    if expected==200:
        assert res.json()['status']=='COMPLETED' and res.json()['content']=='Analysis completed'
    print('OBSERVED', statuses[0], res.status_code)
asyncio.run(run())
"""


def change(action):
    output = compose('run', '--rm', '-T', '--no-deps', 'session-test',
                     'node', 'versioned-test.mjs', schema, action)
    assert 'PASS Versioned ' + action in output
    for line in output.splitlines():
        if line.startswith('REVIEW '):
            reviews.append(dict(json.loads(line[7:]), phase=action))


def verify(label, expected):
    before = count()
    proof = compose('exec', '-T', 'control', 'node', '--input-type=module', '-e', PROOF,
                    parent, str(expected))
    output = compose('exec', '-T', 'consumer-os', 'python', '-c', WORKFLOW, str(expected), data=proof)
    observed, = [line for line in output.splitlines() if line.startswith('OBSERVED ')]
    gateway, workflow = map(int, observed.split()[1:])
    if expected == 200:
        audit = '''import {pool} from './fixture.mjs'
const result = await pool.query(
  "SELECT event FROM gw_audit WHERE event->>'parentRunId'=$1 AND event->>'mode'='authorize' AND event->>'outcome'='allow' ORDER BY seq DESC LIMIT 1",
  [process.argv[1]])
const event = result.rows[0]?.event
if (!event?.changeId || event.subscriptionRevision!==1 || event.subscriptionId!==process.argv[2])
  throw Error('missing applied version in gateway audit')
await pool.end()'''
        compose('exec', '-T', 'control', 'node', '--input-type=module', '-e', audit, parent,
                'initial' if label == 'approved' else 'renewed')
    delta = count() - before
    assert delta == int(expected == 200), delta
    insurance = metadata('insurance')
    assert insurance == 200
    assert registry()['revision'] == bound['revision']
    results.append(dict(case=label, gateway=gateway, workflow_http=workflow,
                        provider_new_runs=delta, insurance_metadata=insurance))
    print(f'PASS {label}: Gateway {expected}, Provider +{delta}, insurance 200', flush=True)


if __name__ == '__main__':
    results, reviews = [], []
    schema = 'gw_versioned_' + uuid4().hex
    parent = str(uuid4())
    original = registry()
    bound = json.loads(json.dumps(original))
    bound['revision'] += 1
    grant, = [g for g in bound['subscriptions'] if g['consumerTenantId'] == 'payment'
              and g['publicationId'] == 'impact-analysis' and g['environment'] == 'uat'
              and g['providerTenantId'] == 'knowledge' and g['contractVersion'] == 'v1']
    step = dict(workflowId='payment-review', stepId='analyze')
    grant.update(step, scope='step', actions=['invoke'],
                 consumerRuntimeId='11111111-1111-4111-8111-111111111111',
                 versioned=dict(schema=schema, providerRuntimeId='44444444-4444-4444-8444-444444444444'))
    bound.setdefault('parents', []).append(dict(step, parentRunId=parent, workloadId='worker',
                                                subject='developer', active=True))
    try:
        change('submit')
        apply(bound)
        try:
            verify('pending', 403)
            change('approve')
            verify('approved', 200)
            change('fault')
            verify('unavailable', 503)
            change('recover')
            change('revoke')
            verify('revoked', 403)
            change('restore')
            verify('restored', 200)
        finally:
            if registry()['revision'] != bound['revision']:
                raise RuntimeError('concurrent change, refusing to overwrite')
            original['revision'] = bound['revision'] + 1
            apply(original)
    finally:
        change('cleanup')
    report = dict(checkedAt=datetime.now(timezone.utc).isoformat(),
                  registryRevision=bound['revision'], reviews=reviews, results=results)
    (ROOT / '.local/versioned-results.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
