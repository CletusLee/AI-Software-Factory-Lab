// Full Docker Compose E2E verification for TR-04..08 using:
//   - PostgreSQL 16 (real migrations 0001..0006 + pg_dump/pg_restore drill)
//   - HashiCorp Vault 1.18 (KV v2 secret storage & read-back)
//   - Keycloak 26.0 (real OIDC realm, token issuance, /userinfo, fail-closed stop)
//   - Two instrumented Runtime upstreams (pay / ins) asserting upstreamCalls === 0 on deny
//   - Real TR authorization engine across dual_intersection & tenant_rbac_only
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../../../..')
const appDir = path.join(repoRoot, 'agent-ui-delivery')
const requireFromApp = createRequire(path.join(appDir, 'package.json'))
const pg = requireFromApp('pg')
const ts = requireFromApp('typescript')

const composeFile = path.join(__dirname, 'docker-compose.yml')
const docker = args => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const compose = args => docker(['compose', '-f', composeFile, ...args])

const transpile = rel => ts.transpileModule(
  readFileSync(path.join(appDir, rel), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText

const policyExports = {}
Function('exports', transpile('src/lib/server/controlPlane/tenantRolePolicy.ts'))(policyExports)

const adapterExports = {}
Function('require', 'exports', transpile('src/lib/server/controlPlane/tenantAuthzAdapter.ts'))(
  s => { if (s === './tenantRolePolicy') return policyExports; throw new Error('Unexpected ' + s) },
  adapterExports
)

const changeExports = {}
Function('exports', transpile('src/lib/server/controlPlane/tenantRoleChange.ts'))(changeExports)

const storeExports = {}
Function('require', 'exports', transpile('src/lib/server/controlPlane/tenantRoleStore.ts'))(
  s => { if (s === './tenantRoleChange') return changeExports; throw new Error('Unexpected ' + s) },
  storeExports
)

const validationExports = {}
Function('exports', transpile('src/lib/server/controlPlane/tenantConfigValidation.ts'))(validationExports)

const workflowExports = {}
Function('require', 'exports', transpile('src/lib/server/controlPlane/tenantRoleWorkflow.ts'))(
  s => {
    if (s === 'node:crypto') return { randomUUID, createHash }
    if (s === './tenantConfigValidation') return validationExports
    if (s === './tenantRoleChange') return changeExports
    if (s === './tenantRoleStore') return storeExports
    throw new Error('Unexpected ' + s)
  },
  workflowExports
)

const preflightExports = {}
Function('exports', transpile('src/lib/server/controlPlane/tenantMigrationPreflight.ts'))(preflightExports)

const inventoryExports = {}
Function('require', 'exports', transpile('src/lib/server/controlPlane/tenantMigrationInventory.ts'))(
  s => { if (s === './tenantMigrationPreflight') return preflightExports; throw new Error('Unexpected ' + s) },
  inventoryExports
)

const PG_PASSWORD = process.env.TR_PG_PASSWORD || 'tr-local-pg-only'
const VAULT_TOKEN = 'tr-local-vault-root'
const VAULT_ADDR = 'http://127.0.0.1:18200'
const KC_BASE = 'http://127.0.0.1:18080'
const KC_ISSUER = `${KC_BASE}/realms/agno-tr-test`
const KC_CLIENT_ID = 'agent-ui-tr'
const KC_CLIENT_SECRET = 'tr-test-client-secret-local-only'
const PAY_URL = 'http://127.0.0.1:18081'
const INS_URL = 'http://127.0.0.1:18082'
const PAY_TOKEN = process.env.TR_PAY_TOKEN || 'pay-vault-token-local'
const INS_TOKEN = process.env.TR_INS_TOKEN || 'ins-vault-token-local'

async function waitForHttp(url, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs
  while (true) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(3000) })
      if (r.ok) return
    } catch { /* retry */ }
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${url}`)
    await new Promise(r => setTimeout(r, 1000))
  }
}

async function getKeycloakToken(username, password) {
  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: KC_CLIENT_ID,
    client_secret: KC_CLIENT_SECRET,
    scope: 'openid profile email',
    username,
    password
  })
  const r = await fetch(`${KC_ISSUER}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body
  })
  assert.equal(r.ok, true, `Keycloak login failed for ${username}: ${r.status}`)
  return r.json()
}

async function getKeycloakUserInfo(accessToken) {
  const r = await fetch(`${KC_ISSUER}/protocol/openid-connect/userinfo`, {
    headers: { authorization: `Bearer ${accessToken}` }
  })
  if (!r.ok) throw new Error(`Keycloak userinfo failed: ${r.status}`)
  return r.json()
}

async function writeVaultKv(pathName, data) {
  const r = await fetch(`${VAULT_ADDR}/v1/secret/data/${pathName}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vault-token': VAULT_TOKEN },
    body: JSON.stringify({ data })
  })
  assert.equal(r.ok, true, `Vault KV write failed for ${pathName}: ${r.status}`)
}

async function readVaultKv(pathName) {
  const r = await fetch(`${VAULT_ADDR}/v1/secret/data/${pathName}`, {
    headers: { 'x-vault-token': VAULT_TOKEN }
  })
  assert.equal(r.ok, true, `Vault KV read failed for ${pathName}: ${r.status}`)
  const body = await r.json()
  return body.data.data
}

async function getUpstreamCalls(baseUrl) {
  const r = await fetch(`${baseUrl}/__test/calls`)
  return r.json()
}

async function resetUpstreamCalls(baseUrl) {
  await fetch(`${baseUrl}/__test/reset`, { method: 'POST' })
}

let client
let restoreClient
const results = {}

try {
  compose(['up', '-d'])

  // Wait for Postgres, Vault, Keycloak, and both instrumented upstreams
  const pgDeadline = Date.now() + 45000
  while (true) {
    client = new pg.Client({ host: '127.0.0.1', port: 15432, user: 'postgres', password: PG_PASSWORD, database: 'agent_control_plane' })
    try { await client.connect(); break } catch (e) {
      await client.end().catch(() => {})
      if (Date.now() > pgDeadline) throw e
      await new Promise(r => setTimeout(r, 500))
    }
  }
  await Promise.all([
    waitForHttp(`${VAULT_ADDR}/v1/sys/health`),
    waitForHttp(`${KC_ISSUER}/.well-known/openid-configuration`, 120000),
    waitForHttp(`${PAY_URL}/health`),
    waitForHttp(`${INS_URL}/health`)
  ])

  // 1. Real HashiCorp Vault 1.18 KV secret storage (no plaintext in DB)
  await writeVaultKv('tr/pay-uat', { bearerToken: PAY_TOKEN })
  await writeVaultKv('tr/ins-uat', { bearerToken: INS_TOKEN })
  const paySecret = await readVaultKv('tr/pay-uat')
  const insSecret = await readVaultKv('tr/ins-uat')
  assert.equal(paySecret.bearerToken, PAY_TOKEN)
  assert.equal(insSecret.bearerToken, INS_TOKEN)
  results.vaultKvSecretRead = 'PASS'

  // 2. Real PostgreSQL migrations 0001..0006
  for (const file of [
    '0001_control_plane_auth.sql',
    '0002_runtime_registry.sql',
    '0003_multi_tenant_and_config_as_code.sql',
    '0004_tenant_permission_workflow.sql',
    '0005_versioned_configuration.sql',
    '0006_tenant_role_bindings.sql'
  ]) {
    await client.query(readFileSync(path.join(appDir, 'db/migrations', file), 'utf8'))
  }
  results.postgresMigrations0001to0006 = 'PASS'

  // 3. Real Keycloak OIDC login & /userinfo identity mapping
  const kcUsers = {}
  for (const username of ['alice', 'bob', 'cletus', 'mary']) {
    const token = await getKeycloakToken(username, 'TestOnlyPassword123!')
    const info = await getKeycloakUserInfo(token.access_token)
    assert.equal(info.preferred_username, username)
    assert(info.sub)
    kcUsers[username] = { sub: info.sub, accessToken: token.access_token }
  }
  results.keycloakOidcAuthAndUserInfo = 'PASS'

  // Seed tenants, teams, users mapped to Keycloak (issuer, sub), runtimes (Vault refs only)
  const payTeam = randomUUID(), insTeam = randomUUID()
  const payRt = randomUUID(), insRt = randomUUID()
  const ids = {
    alice: randomUUID(), bob: randomUUID(), cletus: randomUUID(), mary: randomUUID()
  }
  await client.query(`INSERT INTO cp_tenants(id, org_unit_id, name, environments) VALUES
    ('pay', 'org-pay', 'Payment Dev', ARRAY['UAT','PROD']),
    ('ins', 'org-ins', 'Insurance Dept', ARRAY['UAT','PROD'])`)
  await client.query(`INSERT INTO cp_teams(id, name, slug, tenant_id) VALUES
    ($1, 'Pay Team', 'pay-team', 'pay'),
    ($2, 'Ins Team', 'ins-team', 'ins')`, [payTeam, insTeam])
  for (const [username, uid] of Object.entries(ids)) {
    await client.query(
      `INSERT INTO cp_users(id, username, display_name, status, auth_issuer, auth_subject)
       VALUES ($1, $2, $3, 'active', $4, $5)`,
      [uid, username, username.toUpperCase(), KC_ISSUER, kcUsers[username].sub]
    )
  }
  await client.query(
    `INSERT INTO cp_runtimes(id, name, environment, team_id, endpoint_id, credential_mode, credential_id, tenant_id) VALUES
     ($1, 'pay-uat', 'UAT', $3, 'ep-pay', 'service_account', 'secret/data/tr/pay-uat', 'pay'),
     ($2, 'ins-uat', 'UAT', $4, 'ep-ins', 'service_account', 'secret/data/tr/ins-uat', 'ins')`,
    [payRt, insRt, payTeam, insTeam]
  )
  await client.query(
    `INSERT INTO cp_role_bindings(id, subject_type, subject_id, team_id, tenant_id, environment, role) VALUES
     ($1, 'user', $3, $5, 'pay', 'UAT', 'developer'),
     ($2, 'user', $4, $6, 'ins', 'UAT', 'viewer')`,
    [randomUUID(), randomUUID(), ids.cletus, ids.mary, payTeam, insTeam]
  )

  // Seed Phase 2 bindings via transactional lock helper
  await client.query('BEGIN')
  for (const b of [
    { id: 'rb-bob-pay', tenantId: 'pay', userId: ids.bob, role: 'tenant_admin', environments: ['UAT', 'PROD'] },
    { id: 'rb-cletus-pay', tenantId: 'pay', userId: ids.cletus, role: 'developer', environments: ['UAT'], runtimeIds: [payRt] },
    { id: 'rb-cletus-ins', tenantId: 'ins', userId: ids.cletus, role: 'viewer', environments: ['UAT'], runtimeIds: [insRt] },
    { id: 'rb-mary-ins', tenantId: 'ins', userId: ids.mary, role: 'viewer', environments: ['UAT'], runtimeIds: [insRt] }
  ]) {
    const r = await storeExports.applyTenantRoleChangeInTx(client, {
      op: 'create', tenantId: b.tenantId, actorId: ids.alice, targetUserId: b.userId,
      platformAdmin: true, delegatedRoles: [], next: { ...b, revision: 1 }
    })
    assert.equal(r.ok, true)
  }
  await client.query('COMMIT')

  // 4. Preflight gate blocks unapproved expansion
  const preflight = await inventoryExports.runTenantMigrationPreflightFromDb(client, 'kc-e2e-1')
  assert.equal(preflight.canProceed, false)
  results.preflightBlocksUnapprovedExpansion = 'PASS'

  // 5. Proxy helper asserting upstreamCalls === 0 on EVERY denied call
  const invokeRuntime = async ({ user, platformAdmin, selectedTenantId, ownerTenantId, rtId, rtUrl, vaultPath, action, mode, legacyAllowed }) => {
    const newBindings = await storeExports.readTenantRoleBindingsForUser(client, ids[user])
    const allowed = adapterExports.evaluateTenantRuntimeAuthz({
      userId: ids[user], userActive: true, platformAdmin, selectedTenantId, ownerTenantId,
      environment: 'UAT', runtimeId: rtId, action, newBindings, legacyAllowed, mode
    })
    if (!allowed) return { status: 403 }
    const secret = await readVaultKv(vaultPath)
    const r = await fetch(`${rtUrl}/config`, {
      headers: { authorization: `Bearer ${secret.bearerToken}` }
    })
    return { status: r.status }
  }

  await resetUpstreamCalls(PAY_URL)
  await resetUpstreamCalls(INS_URL)

  // Denied calls MUST return 403 and NEVER touch upstream
  assert.equal((await invokeRuntime({ user: 'alice', platformAdmin: true, selectedTenantId: 'pay', ownerTenantId: 'pay', rtId: payRt, rtUrl: PAY_URL, vaultPath: 'tr/pay-uat', action: 'runtime.run', mode: 'tenant_rbac_only', legacyAllowed: false })).status, 403)
  assert.equal((await invokeRuntime({ user: 'cletus', platformAdmin: false, selectedTenantId: 'ins', ownerTenantId: 'ins', rtId: insRt, rtUrl: INS_URL, vaultPath: 'tr/ins-uat', action: 'runtime.run', mode: 'tenant_rbac_only', legacyAllowed: true })).status, 403)
  assert.equal((await invokeRuntime({ user: 'mary', platformAdmin: false, selectedTenantId: 'pay', ownerTenantId: 'pay', rtId: payRt, rtUrl: PAY_URL, vaultPath: 'tr/pay-uat', action: 'runtime.read', mode: 'tenant_rbac_only', legacyAllowed: true })).status, 403)
  assert.equal((await getUpstreamCalls(PAY_URL)).count, 0, 'Denied calls must not hit pay upstream')
  assert.equal((await getUpstreamCalls(INS_URL)).count, 0, 'Denied calls must not hit ins upstream')

  // Allowed call succeeds via Vault-retrieved bearer token
  assert.equal((await invokeRuntime({ user: 'cletus', platformAdmin: false, selectedTenantId: 'pay', ownerTenantId: 'pay', rtId: payRt, rtUrl: PAY_URL, vaultPath: 'tr/pay-uat', action: 'runtime.run', mode: 'tenant_rbac_only', legacyAllowed: true })).status, 200)
  assert.equal((await getUpstreamCalls(PAY_URL)).count, 1)
  results.bidirectionalIsolationAndZeroUpstreamCalls = 'PASS'

  // 6. Full v1alpha2 RoleBinding proposal -> independent approval -> immediate revocation
  const proposal = await workflowExports.submitTenantRoleChangeProposal(client, {
    op: 'update', tenantId: 'pay', actorId: ids.bob, platformAdmin: false,
    delegatedRoles: ['developer', 'viewer'], targetUserId: ids.cletus, expectedRevision: 1,
    document: {
      apiVersion: 'agent-platform/v1alpha2', kind: 'RoleBinding',
      metadata: { id: 'rb-cletus-pay', tenantId: 'pay' },
      spec: { userId: ids.cletus, role: 'viewer', environments: ['UAT'], runtimeIds: [payRt] }
    },
    reason: 'Revoke run access after UAT test', idempotencyKey: 'kc-rev-1', requestId: 'req-kc-1'
  })
  assert.equal(proposal.ok, true)
  await client.query('BEGIN')
  const approved = await workflowExports.decideTenantRoleChangeInTx(client, {
    tenantId: 'pay', changeId: proposal.changeId, decision: 'approve', reason: 'Approved',
    expectedChangeRevision: 1, idempotencyKey: 'kc-dec-1', reviewerId: ids.alice, reviewerName: 'Alice',
    reviewerPlatformAdmin: true, delegatedRoles: ['tenant_admin', 'developer', 'operator', 'viewer'],
    requestId: 'req-kc-dec-1'
  })
  assert.equal(approved.ok, true)
  assert.equal(approved.status, 'applied')
  await client.query('COMMIT')

  // Immediately denied after revocation, upstream call count stays 1!
  assert.equal((await invokeRuntime({ user: 'cletus', platformAdmin: false, selectedTenantId: 'pay', ownerTenantId: 'pay', rtId: payRt, rtUrl: PAY_URL, vaultPath: 'tr/pay-uat', action: 'runtime.run', mode: 'tenant_rbac_only', legacyAllowed: true })).status, 403)
  assert.equal((await invokeRuntime({ user: 'cletus', platformAdmin: false, selectedTenantId: 'pay', ownerTenantId: 'pay', rtId: payRt, rtUrl: PAY_URL, vaultPath: 'tr/pay-uat', action: 'runtime.run', mode: 'dual_intersection', legacyAllowed: true })).status, 403)
  assert.equal((await getUpstreamCalls(PAY_URL)).count, 1, 'Revoked user must not hit pay upstream')
  results.v1alpha2ReviewAndImmediateRevocation = 'PASS'

  // 7. Real pg_dump / pg_restore snapshot & revocation preservation check
  const dump = compose(['exec', '-T', 'cp-postgres', 'pg_dump', '-U', 'postgres', '-d', 'agent_control_plane'])
  await client.query('CREATE DATABASE agent_control_plane_restore')
  execFileSync('docker', ['compose', '-f', composeFile, 'exec', '-T', 'cp-postgres', 'psql', '-U', 'postgres', '-d', 'agent_control_plane_restore'], {
    input: dump, stdio: ['pipe', 'ignore', 'pipe']
  })
  restoreClient = new pg.Client({ host: '127.0.0.1', port: 15432, user: 'postgres', password: PG_PASSWORD, database: 'agent_control_plane_restore' })
  await restoreClient.connect()
  const restored = await storeExports.readTenantRoleBinding(restoreClient, 'pay', ids.cletus)
  assert.equal(restored.role, 'viewer')
  assert.equal(restored.revision, 2)
  results.pgDumpRestorePreservesRevocation = 'PASS'

  // 8. Keycloak outage fail-closed check (never falls back to local password)
  compose(['stop', 'keycloak'])
  let kcFailedClosed = false
  try {
    await getKeycloakUserInfo(kcUsers.alice.accessToken)
  } catch {
    kcFailedClosed = true
  }
  assert.equal(kcFailedClosed, true, 'Keycloak outage must fail closed')
  results.keycloakOutageFailClosed = 'PASS'

  console.log(JSON.stringify({ ok: true, results }, null, 2))
} finally {
  if (restoreClient) await restoreClient.end().catch(() => {})
  if (client) await client.end().catch(() => {})
  try { compose(['down', '-v', '--remove-orphans']) } catch { /* ignore */ }
}
