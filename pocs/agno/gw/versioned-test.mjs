// Disposable schema only. Use the UI's plan, submit and approval implementations.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { load } from './load-ui.mjs'

const [schema, action] = process.argv.slice(2)
assert.match(schema, /^gw_versioned_[a-f0-9]{32}$/)
const password = readFileSync('/certs/postgres-password', 'utf8').trim()
Object.assign(process.env, {
  CONTROL_PLANE_MODE: 'managed',
  CONTROL_PLANE_MULTI_TENANT: 'true',
  CONTROL_PLANE_CONFIG_MODE: 'versioned',
  CONTROL_PLANE_AUTH_PROVIDER: 'postgres',
  CONTROL_PLANE_AUTHZ_PROVIDER: 'postgres',
  CONTROL_PLANE_DATABASE_URL:
    'postgresql://postgres:' + encodeURIComponent(password) + '@db/postgres',
  CONTROL_PLANE_DB_SCHEMA: schema
})
const { cpDb: db } = load('/ui/src/lib/server/controlPlane/db')
const { createLocalSession } = load('/ui/src/lib/server/controlPlane/providers')
const worker = '11111111-1111-4111-8111-111111111111'
const provider = '44444444-4444-4444-8444-444444444444'
const step = { consumerRuntimeId: worker, workflowId: 'payment-review', stepId: 'analyze' }
const routes = '/ui/src/app/api/control-plane/v1/tenants/[tenantId]/config/'
async function post(name, path, body, changeId) {
  const tenantId = name === 'author' ? 'payment' : name
  const user = (await db.query('SELECT id FROM cp_users WHERE username=$1', [name])).rows[0]
  const session = await createLocalSession(user.id)
  const route = load(routes + path + '/route')
  const req = new Request(
    'https://ui.test/api/control-plane/v1/tenants/' +
      tenantId +
      '/config/' +
      path.replace('[changeId]', changeId),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-Id': tenantId,
        Cookie: 'cp_session=' + session.sessionToken,
        'X-CSRF-Token': session.csrfToken,
        'Idempotency-Key': randomUUID()
      },
      body: JSON.stringify(body)
    }
  )
  const res = await route.POST(req, { params: Promise.resolve({ tenantId, changeId }) })
  const result = await res.json()
  assert.equal(
    res.status,
    path === 'changes' ? 202 : 200,
    JSON.stringify([path, res.status, result.code, result.blockingReasons])
  )
  // Keep only the approval transition. Session material and request bodies stay local.
  console.log(
    'REVIEW ' +
      JSON.stringify({
        actor: name,
        route: path.split('/').at(-1),
        http: res.status,
        state: result.decision ?? result.status,
        revision: result.changeRevision
      })
  )
  return result
}
async function setup() {
  await db.query('CREATE SCHEMA ' + schema)
  assert.equal((await db.query('SELECT current_schema() AS s')).rows[0].s, schema)
  for (const f of readdirSync('/ui/db/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort())
    await db.query(readFileSync('/ui/db/migrations/' + f, 'utf8'))
  for (const [tenant, id] of [
    ['payment', worker],
    ['knowledge', provider]
  ]) {
    await db.query("INSERT INTO cp_tenants(id,name,org_unit_id) VALUES ($1,$1,'org')", [tenant])
    await db.query(
      'INSERT INTO cp_teams(id,name,slug,tenant_id) VALUES(gen_random_uuid(),$1,$1,$1)',
      [tenant]
    )
    await db.query(
      `INSERT INTO cp_runtimes(id,name,environment,team_id,endpoint_id,credential_mode,tenant_id)
      SELECT $1,$2,'UAT',id,$2,'service_account',$2 FROM cp_teams WHERE tenant_id=$2`,
      [id, tenant]
    )
  }
  await db.query(
    `INSERT INTO cp_shared_services(id,provider_tenant_id,environment,owner_team_id,
    service_category,runtime_id,component_kind,component_id,contract_version,input_schema_ref,
    output_schema_ref,visibility,allowed_tenant_ids,applied_commit)
    SELECT 'impact-analysis','knowledge','UAT',id,'analysis',$1,'agent','impact-analysis','v1',
    'input','output','listed',ARRAY['payment'],'versioned' FROM cp_teams WHERE tenant_id='knowledge'`,
    [provider]
  )
  for (const name of ['author', 'payment', 'knowledge']) {
    const id = randomUUID()
    await db.query('INSERT INTO cp_users(id,username,display_name) VALUES($1,$2,$2)', [id, name])
    await db.query(
      "INSERT INTO cp_role_bindings(id,subject_type,subject_id,role) VALUES(gen_random_uuid(),'user',$1,'platform_admin')",
      [id]
    )
    await db.query('INSERT INTO cp_tenant_members(user_id,tenant_id) VALUES($1,$2)', [
      id,
      name === 'author' ? 'payment' : name
    ])
  }
}
async function change() {
  const metadata = {
    id: action === 'restore' ? 'renewed' : 'initial',
    tenantId: 'payment',
    environment: 'UAT'
  }
  const kind = 'ServiceSubscription'
  const document = {
    apiVersion: 'agent-platform/v1alpha1',
    kind,
    metadata,
    spec: {
      ...step,
      providerTenantId: 'knowledge',
      publicationId: 'impact-analysis',
      contractVersion: 'v1',
      actions: ['invoke'],
      maxConcurrentRuns: 1,
      timeoutSeconds: 30,
      expiresAt: new Date(Date.now() + 3600000).toISOString()
    }
  }
  const item =
    action === 'revoke' ? { op: 'delete', expectedRevision: 1 } : { op: 'create', document }
  const plan = await post('author', 'plans', {
    environment: 'UAT',
    changes: [{ ...item, kind, ...metadata }]
  })
  assert.equal(plan.decision, 'review', JSON.stringify(plan.blockingReasons))
  const result = await post('author', 'changes', {
    reason: 'Gateway regression',
    planId: plan.planId,
    digest: plan.digest,
    intent: 'submit'
  })
  assert.equal(result.status, 'in_review')
  if (action !== 'submit') await approve(result)
}
async function approve(result) {
  for (const name of action === 'revoke' ? ['payment'] : ['payment', 'knowledge']) {
    result = await post(
      name,
      'changes/[changeId]/decisions',
      {
        decision: 'approve',
        expectedChangeRevision: result.changeRevision,
        reason: 'Gateway regression'
      },
      result.changeId
    )
    if (name === 'payment' && action !== 'revoke') assert.equal(result.status, 'in_review')
  }
  assert.equal(result.status, 'applied')
}
try {
  if (action === 'submit') await setup()
  if (action === 'cleanup') await db.query('DROP SCHEMA ' + schema + ' CASCADE')
  else if (action === 'approve') {
    await approve(
      (
        await db.query(
          `SELECT id AS "changeId",change_revision AS "changeRevision" FROM cp_config_changes WHERE status='in_review'`
        )
      ).rows[0]
    )
  } else if (action === 'fault')
    await db.query('ALTER TABLE cp_service_subscriptions RENAME TO offline_subscriptions')
  else if (action === 'recover')
    await db.query('ALTER TABLE offline_subscriptions RENAME TO cp_service_subscriptions')
  else if (['submit', 'revoke', 'restore'].includes(action)) await change()
  else throw Error('unknown action')
  console.log('PASS Versioned', action)
} finally {
  await db.shutdown()
}
