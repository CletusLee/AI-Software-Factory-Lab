import assert from 'node:assert/strict'
import { randomUUID, sign } from 'node:crypto'
import { get } from 'node:https'
import { setTimeout as delay } from 'node:timers/promises'
import { policy, registry, token, host, pool, target } from './fixture.mjs'
import { call, cert } from './tls.mjs'

const endpoint = 'https://provider:8443'
const impact = '/agents/impact-analysis'
const management = {
  runtimeId: 'knowledge',
  action: 'probe',
  subject: 'probe',
  method: 'GET',
  path: '/health'
}
const manage = (path, bearer) =>
  call('management', endpoint + path, { headers: { Authorization: 'Bearer ' + bearer } })
async function probe() {
  for (const path of ['/health', '/info', '/config']) {
    const signed = await policy.management({ ...management, path })
    const res = await manage(path, signed.token)
    assert.equal(res.status, 200)
    assert.deepEqual(JSON.parse(res.body), path === '/health' ? { status: 'ok' } : { id: 'knowledge' })
    assert.equal((await manage(impact, signed.token)).status, 401)
  }
  console.log('restricted management probes passed')
}
async function gateway(path, id, status, { context, operation, message, headers = {} } = {}) {
  const res = await fetch('https://' + host + ':9443' + path, {
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
    method: message ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + token(id),
      ...(context && { 'X-Execution-Context': context }),
      ...(operation && { 'X-Operation-Id': operation }),
      ...headers
    },
    body: message
      ? new URLSearchParams({ message, stream: 'false', user_id: 'spoof', session_id: 'spoof' })
      : undefined
  })
  assert.equal(res.status, status, id + ' ' + path + ' received ' + res.status + ' expected ' + status)
  assert.equal(res.headers.has('authorization'), false)
  assert.match(res.headers.get('cache-control'), /no-store/)
  if (status === 200) return res.json()
}
async function runCount() {
  return Number((await pool.query('SELECT count(*) FROM gw_run')).rows[0].count)
}
async function observed(id) {
  for (let i = 0; i < 30; i++) {
    if ((await pool.query('SELECT 1 FROM gw_run WHERE run_id=$1', [id])).rowCount) return
    await delay(100)
  }
  assert.fail('missing report')
}
async function verify() {
  await probe()
  const workspace = {
    ...management,
    action: 'workspace',
    subject: 'developer',
    tenantId: 'knowledge',
    path: impact
  }
  const signed = await policy.management(workspace)
  assert.equal((await manage(impact, signed.token)).status, 200)
  for (const changes of [
    { aud: 'other' },
    { environment: 'prod' },
    { method: 'POST' },
    { exp: signed.claims.iat + 61 },
    { exp: signed.claims.iat - 1 },
    { componentId: 'other' },
    { runId: 'different' },
    { action: 'probe' },
    { iss: 'other' },
    { kid: 'retired' }
  ]) {
    const header = { alg: 'RS256', typ: 'JWT', kid: changes.kid || 'gw-1' }
    const data = [header, { ...signed.claims, ...changes }]
      .map((obj) => Buffer.from(JSON.stringify(obj)).toString('base64url'))
      .join('.')
    const jwt =
      data + '.' + sign('RSA-SHA256', Buffer.from(data), cert('gw-1.key')).toString('base64url')
    assert.ok([401, 403].includes((await manage(impact, jwt)).status))
  }
  const short = await policy.management({ ...workspace, expiresAt: Math.floor(Date.now() / 1000) + 2 })
  assert.equal((await manage(impact, short.token)).status, 200)
  await delay(2100)
  assert.equal((await manage(impact, short.token)).status, 401)
  await assert.rejects(policy.management({ ...workspace, tenantId: 'payment' }), { status: 403 })
  const business = await policy.authorize({
    host,
    path: impact,
    method: 'GET',
    authorization: 'Bearer ' + token('payment')
  })
  assert.equal((await manage(impact, business.token)).status, 403)
  for (const bad of [token('payment'), 'old-key', signed.token.slice(0, -10) + 'AAAAAAAAAA'])
    assert.equal((await manage(impact, bad)).status, 401)
  await assert.rejects(
    new Promise((resolve, reject) =>
      get(
        endpoint + impact,
        { headers: { Authorization: 'Bearer ' + business.token }, maxVersion: 'TLSv1.2' },
        resolve
      ).on('error', reject)
    ),
    (e) => /alert handshake failure/i.test(e.message)
  )
  const body = {
    message: 'fixture',
    headers: {
      'X-User-Id': 'spoof',
      'X-Tenant-Id': 'spoof',
      'X-Forwarded-Host': 'bad',
      Cookie: 'session=spoof'
    }
  }
  const proof = (subject) =>
    policy.context({ ...target, publicationId: 'impact-analysis', workloadId: 'worker', subject })
  const invoke = impact + '/runs',
    regression = '/agents/regression-test/runs'
  const result = await gateway(invoke, 'payment', 200, body)
  assert.ok(result.run_id && result.session_id && result.session_id !== 'spoof')
  await observed(result.run_id)
  const lookup = invoke + '/' + result.run_id
  await gateway(lookup, 'payment', 200)
  const initial = await runCount()
  await gateway(lookup, 'insurance', 403)
  await gateway(lookup, 'worker', 403, { context: await proof('developer') })
  await gateway(invoke, 'worker', 403, body)
  await gateway(invoke, 'worker', 401, { ...body, context: 'fake' })
  for (const name of ['viewer', 'admin'])
    await gateway(invoke, 'worker', 403, { ...body, context: await proof(name) })
  await gateway(regression, 'insurance', 403, { ...body, operation: randomUUID() })
  await gateway(regression, 'payment', 403, body)
  await gateway('/agents/unpublished/runs', 'payment', 403, body)
  await delay(250)
  assert.equal(await runCount(), initial)
  const second = await gateway(invoke, 'insurance', 200, body)
  assert.notEqual(second.session_id, result.session_id)
  await observed(second.run_id)
  await observed(
    (await gateway(invoke, 'worker', 200, { ...body, context: await proof('developer') })).run_id
  )
  const op = { ...body, operation: randomUUID() }
  const first = await gateway(regression, 'payment', 200, op)
  await observed(first.run_id)
  assert.equal((await gateway(regression, 'payment', 200, op)).run_id, first.run_id)
  await gateway(regression, 'payment', 409, { ...op, message: 'changed' })
  assert.equal(await runCount(), initial + 3)
  console.log('source, JWT, 2 tenants, role intersection, ownership, idempotency passed')
  const snapshot = await registry()
  const changed = structuredClone(snapshot)
  changed.revision++
  changed.publications = changed.publications.filter((p) => p.kind === 'agent')
  changed.subscriptions.find(
    (g) => g.consumerTenantId === 'payment' && g.publicationId === 'impact-analysis'
  ).disabled = true
  await policy.replace(changed)
  try {
    await gateway(invoke, 'payment', 403, body)
    await gateway(lookup, 'payment', 403)
    await gateway(impact, 'insurance', 200)
    await gateway('/teams/analysis-team', 'payment', 403)
    await gateway('/workflows/analysis-workflow', 'insurance', 403)
    assert.equal(await runCount(), initial + 3)
  } finally {
    await policy.replace({ ...snapshot, revision: changed.revision + 1 })
  }
  await gateway(impact, 'payment', 200)
  await gateway('/teams/analysis-team', 'payment', 200)
  await gateway('/workflows/analysis-workflow', 'insurance', 200)
  const audit = await pool.query(
    `SELECT event FROM gw_audit WHERE correlation_id =
    (SELECT correlation_id FROM gw_run WHERE run_id=$1)`,
    [result.run_id]
  )
  assert.ok(['authorize', 'report'].every((mode) => audit.rows.some((r) => r.event.mode === mode)))
  assert.doesNotMatch(JSON.stringify(audit.rows), /Bearer|fixture|spoof/)
  console.log('live revocation, restore and correlated audit passed')
  const base = await registry(),
    scoped = structuredClone(base)
  const grant = scoped.subscriptions.find(
    (g) => g.consumerTenantId === 'payment' && g.publicationId === 'impact-analysis'
  )
  const consumerRuntimeId = scoped.workloads.find((w) => w.workloadId === 'worker').runtimeId
  const step = { workflowId: 'review', stepId: 'analyze' }
  const parentRunId = randomUUID(),
    operation = randomUUID()
  Object.assign(grant, { scope: 'step', ...step, consumerRuntimeId, maxConcurrent: 1 })
  scoped.parents = [{ parentRunId, ...step, workloadId: 'worker', subject: 'developer', active: true }]
  scoped.revision++
  await policy.replace(scoped)
  try {
    const context = await policy.context({
      ...target,
      publicationId: 'impact-analysis',
      workloadId: 'worker',
      subject: 'developer',
      parentRunId,
      operationId: operation
    })
    const req = {
      host,
      method: 'POST',
      path: invoke,
      authorization: 'Bearer ' + token('worker'),
      context,
      operationId: operation,
      inputDigest: 'a'.repeat(64)
    }
    await assert.rejects(policy.preflight([{ ...req, step: { ...step, stepId: 'wrong' } }]), {
      status: 403
    })
    await policy.preflight([{ ...req, step }])
    await gateway(invoke, 'worker', 403, { ...body, context: await proof('developer'), operation })
    await gateway(invoke, 'worker', 403, { ...body, context, operation })
    await policy.reserve(req)
    const child = await gateway(invoke, 'worker', 200, { ...body, context, operation })
    await observed(child.run_id)
    const lease = await pool.query('SELECT terminal FROM gw_lease WHERE operation=$1', [operation])
    assert.equal(lease.rows[0].terminal, 'completed')
    scoped.parents[0].active = false
    scoped.revision++
    await policy.replace(scoped)
    await gateway(invoke + '/' + child.run_id, 'worker', 403, { context, operation })
    console.log('step preflight, parent, quota bypass denial, child and terminal release passed')
  } finally {
    await policy.replace({ ...base, revision: scoped.revision + 1 })
  }
}
try {
  await (process.argv[2] === 'probe' ? probe() : verify())
} finally {
  await pool.end()
}
