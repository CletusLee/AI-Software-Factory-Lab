// Compose-only route integration. Execute actual server modules without a Next.js build or browser.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import pg from 'pg'

const runtimeId = '11111111-1111-4111-8111-111111111111'
const developer = '22222222-2222-4222-8222-222222222222'
const viewer = '33333333-3333-4333-8333-333333333333'
const schema = 'gw_session_' + randomUUID().replaceAll('-', '')
const password = readFileSync('/certs/postgres-password', 'utf8').trim()
Object.assign(process.env, {
  CONTROL_PLANE_MODE: 'managed',
  CONTROL_PLANE_MULTI_TENANT: 'true',
  CONTROL_PLANE_AUTH_PROVIDER: 'postgres',
  CONTROL_PLANE_AUTHZ_PROVIDER: 'postgres',
  CONTROL_PLANE_TENANT_RBAC_MODE: 'tenant_rbac_only',
  CONTROL_PLANE_DATABASE_URL: 'postgresql://postgres:' + encodeURIComponent(password) + '@db/postgres',
  CONTROL_PLANE_DB_SCHEMA: schema,
  GW_CERT_DIR: '/certs',
  GW_CONSUMER_RUNTIME_ID: runtimeId
})

import { load } from './load-ui.mjs'

const route = load(
  '/ui/src/app/api/control-plane/v1/tenants/[tenantId]/capabilities/[publicationId]/invoke/route'
)
const { cpDb } = load('/ui/src/lib/server/controlPlane/db')
const { createLocalSession, revokeSessionById } = load('/ui/src/lib/server/controlPlane/providers')
const pool = new pg.Pool({ host: 'db', user: 'postgres', password, options: '-c search_path=' + schema })

async function setup() {
  assert.equal((await pool.query('SELECT current_schema() AS current')).rows[0].current, schema)
  for (const file of readdirSync('/ui/db/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort()) {
    await pool.query(readFileSync('/ui/db/migrations/' + file, 'utf8'))
  }
  await pool.query("INSERT INTO cp_tenants(id,name,org_unit_id) VALUES ('payment','Payment','org')")
  await pool.query(
    "INSERT INTO cp_teams(id,name,slug,tenant_id) VALUES (gen_random_uuid(),'Payment','payment','payment')"
  )
  await pool.query(
    `INSERT INTO cp_runtimes(id,name,environment,team_id,endpoint_id,credential_mode,tenant_id)
    SELECT $1,'Worker','UAT',id,'worker','service_account','payment' FROM cp_teams`,
    [runtimeId]
  )
  for (const [id, role] of [
    [developer, 'developer'],
    [viewer, 'viewer']
  ]) {
    await pool.query('INSERT INTO cp_users(id,username,display_name) VALUES ($1,$2,$2)', [id, role])
    await pool.query("INSERT INTO cp_tenant_members(user_id,tenant_id) VALUES ($1,'payment')", [id])
    await pool.query(
      `INSERT INTO cp_tenant_role_bindings(id,user_id,tenant_id,role,environments)
      VALUES ($2,$1,'payment',$2,ARRAY['UAT'])`,
      [id, role]
    )
  }
  assert.equal((await cpDb.query('SELECT current_schema() AS current')).rows[0].current, schema)
}

const params = Promise.resolve({ tenantId: 'payment', publicationId: 'impact-analysis' })
const url = 'https://ui.test/api/control-plane/v1/tenants/payment/capabilities/impact-analysis/invoke'
const key = randomUUID()
async function invoke(session, status, headers = {}, message = 'GW session check') {
  const req = new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Tenant-Id': 'payment',
      'Idempotency-Key': key,
      Cookie: 'cp_session=' + session.sessionToken,
      'X-CSRF-Token': session.csrfToken,
      ...headers
    },
    body: JSON.stringify({
      providerTenantId: 'knowledge',
      environment: 'UAT',
      contractVersion: 'v1',
      input: { message }
    })
  })
  const res = await route.POST(req, { params })
  const data = await res.json()
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.equal(res.status, status, 'Expected ' + status + ', got ' + res.status + ' ' + data.code)
  if (status === 202) assert.deepEqual(Object.keys(data).sort(), ['correlationId', 'runId', 'status'])
  return data
}

try {
  await pool.query('CREATE SCHEMA ' + schema)
  await setup()
  const dev = await createLocalSession(developer)
  const readOnly = await createLocalSession(viewer)
  await invoke(dev, 401, { Cookie: '' })
  await invoke(dev, 403, { 'X-CSRF-Token': 'invalid' })
  await invoke(dev, 400, { 'X-Tenant-Id': 'insurance' })
  const denied = await invoke(readOnly, 403)
  assert.equal(denied.code, 'invoke_denied')
  console.log('PASS postgres sessions, CSRF, tenant mismatch, Viewer denied locally')
  const receipt = await invoke(dev, 202)
  assert(receipt.runId && receipt.correlationId)
  await invoke(dev, 409, {}, 'changed')
  let replay
  for (let i = 0; i < 30; i++) {
    await sleep(500)
    replay = await invoke(dev, 202)
    assert.equal(replay.runId, receipt.runId)
    assert.equal(replay.correlationId, receipt.correlationId)
    if (replay.status === 'completed') break
  }
  assert.equal(replay.status, 'completed')
  console.log('PASS Developer mTLS dispatch, 202, 409, stable receipt, completed', receipt.correlationId)
  await pool.query("UPDATE cp_tenant_role_bindings SET role='viewer' WHERE user_id=$1", [developer])
  assert.equal((await invoke(dev, 403)).code, 'invoke_denied')
  await revokeSessionById(dev.sessionId)
  await invoke(dev, 401)
  console.log('PASS live role downgrade and session revocation')
} finally {
  await cpDb.shutdown()
  try {
    await pool.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
  } finally {
    await pool.end()
  }
}
