import test from 'node:test'
import { observeRun } from './status.mjs'
import { PassThrough } from 'node:stream'
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomUUID, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createPolicy, parseTarget } from './policy.mjs'

test('SSE forwards ERROR after initial run id, ignoring other runs', () => {
  const stream = new PassThrough()
  stream.headers = { 'content-type': 'text/event-stream' }
  const reports = []
  observeRun(stream, (runId, status) => reports.push([runId, status]))
  stream.write('data: {"run_id":"r","status":"RUNNING"}\n\n')
  stream.write('data: {"run_id":"other","status":"ERROR"}\n\n')
  stream.write('data: {"run_id":"r","status":"ER')
  stream.end('ROR"}\n\n')
  assert.deepEqual(reports, [
    ['r', 'pending'],
    ['r', 'failed']
  ])
})

test('only exact native routes and methods', () => {
  assert.equal(parseTarget('GET', '/agents/a').action, 'metadata')
  assert.equal(parseTarget('POST', '/teams/a/runs').action, 'invoke')
  assert.equal(parseTarget('GET', '/workflows/a/runs/b').runId, 'b')
  assert.equal(parseTarget('POST', '/agents/a/runs/b/cancel').action, 'run.cancel')
  for (const path of [
    '/agents',
    '/agents/../x',
    '/agents/%2f',
    '/agents/a/runs/b/cancel',
    '/agents/a/runs',
    '/agents/a?bad',
    '/sessions/a',
    '/agents/a/runs/b/resume'
  ]) {
    assert.throws(() => parseTarget('GET', path), { status: 400 })
  }
})

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const hash = (value) => createHash('sha256').update(value).digest('hex')
const actions = ['invoke', 'metadata', 'run.read', 'run.cancel']
const expiresAt = Math.floor(Date.now() / 1000) + 500
const host = 'knowledge.gw.test'
const target = { providerTenantId: 'knowledge', publicationId: 'impact', contractVersion: 'v1' }
const member = { workloadId: 'ui', subject: 'dev', ...target }
const grant = {
  ...target,
  scope: 'tenant',
  consumerTenantId: 'payments',
  environment: 'uat',
  expiresAt,
  actions
}
const input = {
  authorization: 'Bearer robot-key',
  host,
  path: '/agents/impact/runs',
  method: 'POST'
}
function snapshot() {
  return {
    revision: 1,
    runtimes: [
      { runtimeId: 'knowledge', tenantId: 'knowledge', environment: 'uat', host },
      ...['robot', 'ui'].map((runtimeId) => ({
        runtimeId,
        tenantId: 'payments',
        environment: 'uat'
      }))
    ],
    workloads: ['robot', 'ui'].map((id) => ({
      workloadId: id,
      runtimeId: id,
      expiresAt,
      actions,
      autonomous: id === 'robot',
      tokenHash: hash(id + '-key')
    })),
    publications: [
      {
        runtimeId: 'knowledge',
        publicationId: 'impact',
        contractVersion: 'v1',
        kind: 'agent',
        componentId: 'impact',
        isolation: 'stateless'
      }
    ],
    users: ['dev', 'viewer'].map((subject) => ({
      subject,
      tenantId: 'payments',
      actions: subject === 'dev' ? actions : []
    })),
    subscriptions: [{ ...grant }]
  }
}

// No database needed for path, credential, signature and current-policy checks.
function memory(s) {
  const pool = {
    connect: async () => pool,
    release() {},
    query: async (sql) => ({
      rowCount: 1,
      rows: sql.startsWith('SELECT snapshot') ? [{ snapshot: s }] : []
    })
  }
  return createPolicy({ pool, privateKey })
}

for (const key of ['users', 'publications', 'subscriptions']) {
  test('reject duplicate ' + key, async () => {
    const s = snapshot()
    s[key].push({ ...s[key][0] })
    await assert.rejects(memory(s).replace(s), { status: 400 })
  })
}
for (const key of ['users', 'workloads', 'subscriptions']) {
  test('validate actions on ' + key, async () => {
    for (const value of [undefined, 'invoke', ['admin'], [null]]) {
      const s = snapshot()
      s[key][0].actions = value
      await assert.rejects(memory(s).replace(s), { status: 400 })
    }
  })
}

test('autonomous, delegated, role intersection, expiry and revocation', async () => {
  const s = snapshot(),
    cp = memory(s)
  const { token, claims } = await cp.authorize(input)
  const [header, payload, sig] = token.split('.')
  assert(
    verify(
      'RSA-SHA256',
      Buffer.from(header + '.' + payload),
      publicKey,
      Buffer.from(sig, 'base64url')
    )
  )
  assert.equal(claims.exp - claims.iat, 30)
  assert.equal(claims.componentKind, 'agents')
  assert.equal(claims.operationId, undefined)
  const context = await cp.context(member)
  const ui = { ...input, authorization: 'Bearer ui-key' }
  await assert.rejects(cp.authorize(ui), { status: 403 })
  await assert.rejects(cp.authorize({ ...input, context }), { status: 403 })
  await assert.rejects(cp.authorize({ ...ui, context: context + 'x' }), { status: 401 })
  await assert.rejects(
    cp.authorize({ ...ui, context: await cp.context({ ...member, subject: 'viewer' }) }),
    {
      status: 403
    }
  )
  assert.equal((await cp.authorize({ ...ui, context })).claims.sub, 'dev')
  const bound = await cp.context({ ...member, correlationId: 'trace', operationId: 'operation' })
  await assert.rejects(cp.authorize({ ...ui, context: bound, operationId: 'other' }), {
    status: 403
  })
  assert.equal(
    (await cp.authorize({ ...ui, context: bound, operationId: 'operation' })).claims.correlationId,
    'trace'
  )
  s.users[0].disabled = true
  await assert.rejects(cp.authorize({ ...ui, context }), { status: 403 })
  s.subscriptions[0].disabled = true
  await assert.rejects(cp.authorize(input), { status: 403 })
  s.workloads[0].expiresAt = 0
  await assert.rejects(cp.authorize(input), { status: 401 })
})

test('rotation, disabled workloads, cross-environment and ambiguous publications fail closed', async () => {
  const s = snapshot(),
    cp = memory(s)
  s.workloads[0].tokenHash = hash('rotated-key')
  await assert.rejects(cp.authorize(input), { status: 401 })
  const rotated = { ...input, authorization: 'Bearer rotated-key' }
  await cp.authorize(rotated)
  s.workloads[0].disabled = true
  await assert.rejects(cp.authorize(rotated), { status: 401 })
  s.workloads[0].disabled = false
  s.runtimes[0].environment = 'prod'
  await assert.rejects(cp.authorize(rotated), { status: 403 })
  s.runtimes[0].environment = 'uat'
  s.publications.push({ ...s.publications[0], componentId: 'second' })
  await assert.rejects(cp.authorize(rotated), { status: 403 })
  s.subscriptions[0].stepId = 'unexpected'
  await assert.rejects(cp.replace(s), { status: 400 })
})

test('versioned access requires a step and the applied source even with a static grant', async () => {
  const s = snapshot()
  const cp = memory(s)
  const versioned = { schema: 'managed', providerRuntimeId: 'knowledge' }
  Object.assign(s.subscriptions[0], { versioned })
  await assert.rejects(cp.replace(s), { status: 400 })
  const step = { workflowId: 'delivery', stepId: 'check' }
  Object.assign(s.subscriptions[0], step, { scope: 'step', consumerRuntimeId: 'ui' })
  await cp.replace(s)
  const ui = { ...input, authorization: 'Bearer ui-key', context: await cp.context(member), step }
  await assert.rejects(cp.preflight([ui]), { status: 403 })
})

test('required workflow preflight and live parent step recheck', async () => {
  const s = snapshot(),
    cp = memory(s)
  const step = { workflowId: 'delivery', stepId: 'check' }
  Object.assign(s.subscriptions[0], step, { consumerRuntimeId: 'ui', scope: 'step' })
  const ui = { ...input, authorization: 'Bearer ui-key', context: await cp.context(member) }
  await cp.preflight([{ ...ui, step }])
  await assert.rejects(cp.preflight([{ ...ui, step: { ...step, stepId: 'other' } }]), {
    status: 403
  })
  await assert.rejects(cp.authorize(ui), { status: 403 })
  const parent = { ...member, ...step, parentRunId: 'parent', active: true }
  s.parents = [parent]
  ui.context = await cp.context(parent)
  assert.equal((await cp.authorize(ui)).claims.parentRunId, 'parent')
  parent.active = false
  await assert.rejects(cp.authorize(ui), { status: 403 })
})

test('management channel cannot cross tenants or elevate probes', async () => {
  const cp = memory(snapshot())
  const probe = {
    action: 'probe',
    runtimeId: 'knowledge',
    method: 'GET',
    path: '/health',
    subject: 'monitor'
  }
  await cp.management(probe)
  await assert.rejects(cp.management({ ...probe, ...input }), { status: 403 })
  await assert.rejects(
    cp.management({ ...probe, ...input, action: 'workspace', tenantId: 'payments' }),
    {
      status: 403
    }
  )
})

test(
  'PostgreSQL atomic reservations, reconciliation, ownership and audit',
  { skip: !process.env.GW_TEST_DB },
  async () => {
    const { default: pg } = await import('pg')
    const schema = 'gw_test_' + randomUUID().replaceAll('-', '')
    const pool = new pg.Pool({
      host: 'db',
      user: 'postgres',
      password: readFileSync('/certs/postgres-password', 'utf8').trim(),
      options: '-c search_path=' + schema
    })
    try {
      await pool.query('CREATE SCHEMA ' + schema)
      const cp = createPolicy({ pool, privateKey }),
        s = snapshot()
      s.subscriptions[0].maxConcurrent = 1
      await cp.init()
      await cp.replace(s)
      await assert.rejects(cp.replace(s), { status: 409 })
      await assert.rejects(cp.authorize(input), { status: 403 })
      const a = { ...input, operationId: 'a', inputDigest: hash('sample') }
      const b = { ...a, operationId: 'b' }
      await Promise.all([cp.reserve(a), cp.reserve(a)])
      await assert.rejects(cp.reserve({ ...a, inputDigest: hash('different') }), { status: 409 })
      await assert.rejects(cp.reserve(b), { status: 429 })
      const { claims } = await cp.authorize(a)
      const runId = 'run1'
      await cp.finish({ claims, runId, status: '202' })
      const read = { ...input, method: 'GET', path: input.path + '/' + runId }
      await cp.authorize(read)
      await assert.rejects(
        cp.authorize({
          ...read,
          authorization: 'Bearer ui-key',
          context: await cp.context(member)
        }),
        { status: 403 }
      )
      await pool.query("UPDATE gw_lease SET renew_by=now()-interval '1 second'")
      await assert.rejects(cp.reserve(b), { status: 429 })
      await assert.rejects(cp.authorize(a), { status: 403 })
      await cp.finish({ claims, runId, status: 'ERROR' })
      assert.equal((await pool.query('SELECT terminal FROM gw_lease')).rows[0].terminal, 'failed')
      const race = await Promise.allSettled([cp.reserve(b), cp.reserve({ ...b, operationId: 'c' })])
      assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1)
      assert.equal(race.find((r) => r.status === 'rejected').reason.status, 429)
      const events = await pool.query('SELECT event FROM gw_audit')
      assert(!JSON.stringify(events.rows).includes('robot-key'))
      s.revision++
      s.subscriptions = []
      await cp.replace(s)
      await assert.rejects(cp.authorize(read), { status: 403 })
    } finally {
      try {
        await pool.query('DROP SCHEMA ' + schema + ' CASCADE')
      } finally {
        await pool.end()
      }
    }
  }
)

test('dispatch admission and finalization', { skip: !process.env.GW_TEST_DB }, async (t) => {
  const { pool, policy, demo } = await import('./fixture.mjs')
  const { initDispatch, accept, reconcile } = await import('./dispatch.mjs')
  const schema = 'dispatch_test_' + randomUUID().replaceAll('-', '')
  pool.options.options = '-c search_path=' + schema
  await pool.query('CREATE SCHEMA ' + schema)
  t.after(async () => {
    await pool.query('DROP SCHEMA ' + schema + ' CASCADE')
    await pool.end()
  })
  await policy.init()
  await initDispatch()
  const s = demo()
  const g = s.subscriptions[0]
  const request = {
    ...target,
    publicationId: g.publicationId,
    environment: 'uat',
    tenantId: 'payment',
    consumerRuntimeId: s.workloads.find((w) => w.workloadId === 'worker').runtimeId,
    subject: 'developer',
    message: 'sample'
  }
  const apply = () => policy.replace({ ...s, revision: ++s.revision })
  const row = async (id) =>
    (
      await pool.query(
        'SELECT state,terminal FROM gw_dispatch LEFT JOIN gw_lease USING(operation) WHERE operation=$1',
        [id]
      )
    ).rows[0]
  async function until(id, state) {
    for (let i = 0; i < 100; i++) {
      const result = await row(id)
      if (result?.state === state) return result
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.fail('expected ' + state + ', got ' + (await row(id))?.state)
  }
  const send = (id) => accept({ ...request, operationId: hash(id) })
  const downstream = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(null, { status: 503 })
  )
  await t.test('expired limit does not trigger reserve', async () => {
    s.subscriptions.push({ ...g, expiresAt: 1, maxConcurrent: 1 })
    await apply()
    await send('expired')
    await until(hash('expired'), 'unknown')
  })
  s.subscriptions.pop()
  g.maxConcurrent = 1
  await apply()
  await t.test('revocation releases lease after confirmed refusal', async () => {
    downstream.mock.mockImplementation(async () => {
      g.disabled = true
      await apply()
      return new Response(null, { status: 403 })
    })
    await send('deny')
    const result = await until(hash('deny'), 'denied')
    g.disabled = false
    await apply()
    assert.equal(result.terminal, 'denied')
  })
  await t.test('concurrent retries share one receipt and one POST', async () => {
    downstream.mock.resetCalls()
    downstream.mock.mockImplementation(async () => Response.json({ run_id: 'r', status: 'ERROR' }))
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => send('race')))
    assert.equal((await until(hash('race'), 'failed')).terminal, 'failed')
    assert.equal(downstream.mock.callCount(), 1)
    for (const result of results) {
      assert.equal(result.status, 'fulfilled')
      assert.equal(result.value.runId, results[0].value.runId)
    }
    await assert.rejects(accept({ ...request, operationId: hash('race'), message: 'other' }), {
      status: 409
    })
  })
  await t.test('ERROR report reconciles unknown receipt', async () => {
    downstream.mock.mockImplementation(async () => new Response(null, { status: 503 }))
    const { correlationId } = await send('report')
    const operationId = hash('report')
    assert.equal((await until(operationId, 'unknown')).terminal, null)
    await assert.rejects(send('blocked'), { status: 429 })
    assert.equal(await row(hash('blocked')), undefined)
    await reconcile({ claims: { operationId, correlationId }, runId: 'r2', status: 'ERROR' })
    assert.equal((await row(operationId)).state, 'failed')
  })
})
