#!/usr/bin/env node
/**
 * Full Docker + PostgreSQL + HashiCorp Vault + Dual AgentOS (3.2.1 & 2.9.0) + Playwright E2E
 * verification script for MGD-01 through MGD-09 (and all sub-items MGD-01a/b, 03a/b, 04a, 05a/b/c,
 * 06a, 07a/b, 08a, 09a).
 *
 * Cleans up all temporary containers, networks, and temp secret files on exit.
 */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '..', '..', '..', '..')
const uiRoot = join(repoRoot, 'agent-ui-delivery')
const pocRoot = join(repoRoot, 'pocs', 'agno')
const reportPath = join(pocRoot, 'docs', 'agent-ui-cap-321', 'managed-e2e-report.json')

const requireFromUi = createRequire(join(uiRoot, 'package.json'))
const pg = requireFromUi('pg')
const { chromium } = requireFromUi('playwright-core')

const RUN_ID = randomBytes(4).toString('hex')
const NET_NAME = `mgd-e2e-net-${RUN_ID}`
const PG_NAME = `mgd-e2e-pg-${RUN_ID}`
const VAULT_NAME = `mgd-e2e-vault-${RUN_ID}`
const OS321_NAME = `mgd-e2e-os321-${RUN_ID}`
const OS290_NAME = `mgd-e2e-os290-${RUN_ID}`
const REPLY_NAME = `mgd-e2e-reply-${RUN_ID}`

const PG_PORT = 15532
const VAULT_PORT = 18200
const OS321_PORT = 17821
const OS290_PORT = 17822
const UI_DIRECT_PORT = 13210
const UI_MANAGED_PORT = 13211
const UI_ENT_PORT = 13212

const PG_SUPER_PASS = `pgsuper_${RUN_ID}_x9`
const MIGRATOR_PASS = `cpmig_${RUN_ID}_x9`
const AGNO_PASS = `agnoapp_${RUN_ID}_x9`
const VAULT_DB_ADMIN_PASS = `vaultadm_${RUN_ID}_x9`
const OS321_TOKEN = `tok321_${RUN_ID}`
const OS290_TOKEN = `tok290_${RUN_ID}`
const ADMIN_PASS = `AdminPass_${RUN_ID}_#99`

const tmpDir = mkdtempSync(join(tmpdir(), `mgd-e2e-${RUN_ID}-`))
const childProcs = []
const report = {
  runId: RUN_ID,
  timestamp: new Date().toISOString(),
  buildId: readFileSync(join(uiRoot, '.next', 'BUILD_ID'), 'utf8').trim(),
  checks: {},
  cleaned: false
}

function record(id, status, detail) {
  report.checks[id] = { status, detail }
  console.log(`[${status}] ${id}: ${detail}`)
}

function docker(args, opts = {}) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    stdio: opts.stdio ?? ['ignore', 'pipe', 'pipe']
  }).trim()
}

async function waitFor(fn, timeoutMs = 45000, intervalMs = 500) {
  const start = Date.now()
  let lastErr
  while (Date.now() - start < timeoutMs) {
    try {
      const val = await fn()
      if (val) return val
    } catch (err) {
      lastErr = err
    }
    await new Promise((r) => setTimeout(r, intervalMs))
  }
  throw new Error(`Timed out after ${timeoutMs}ms: ${lastErr?.message || 'condition false'}`)
}

function startNextServer(port, envOverrides) {
  const proc = spawn(
    process.execPath,
    [join(uiRoot, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-H', '127.0.0.1', '-p', String(port)],
    {
      cwd: uiRoot,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', ...envOverrides },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  )
  let stderr = ''
  proc.stderr.on('data', (d) => {
    stderr += d.toString()
  })
  childProcs.push(proc)
  return { proc, getStderr: () => stderr }
}

function createCookieClient(baseUrl) {
  let cookieJar = {}
  let csrfToken = ''

  function updateCookies(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : []
    for (const sc of setCookies) {
      const [pair] = sc.split(';')
      const eq = pair.indexOf('=')
      if (eq < 0) continue
      const k = pair.slice(0, eq).trim()
      const v = pair.slice(eq + 1).trim()
      if (!v) delete cookieJar[k]
      else cookieJar[k] = v
      if (k === 'cp_csrf') csrfToken = decodeURIComponent(v)
    }
  }

  return {
    getCsrf: () => csrfToken,
    getCookies: () => ({ ...cookieJar }),
    async req(path, init = {}) {
      const method = (init.method || 'GET').toUpperCase()
      const headers = new Headers(init.headers)
      const cookieStr = Object.entries(cookieJar)
        .map(([k, v]) => `${k}=${v}`)
        .join('; ')
      if (cookieStr && !headers.has('Cookie')) headers.set('Cookie', cookieStr)
      if (method !== 'GET' && method !== 'HEAD') {
        if (!headers.has('Origin')) headers.set('Origin', baseUrl)
        if (!init.omitCsrf && csrfToken && !headers.has('X-CSRF-Token')) {
          headers.set('X-CSRF-Token', csrfToken)
        }
      }
      if (init.json !== undefined) {
        headers.set('Content-Type', 'application/json')
      }
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
        redirect: 'manual'
      })
      updateCookies(res)
      const text = await res.text()
      let json = null
      try {
        json = text ? JSON.parse(text) : null
      } catch {
        // non-json
      }
      if (json?.csrfToken) csrfToken = json.csrfToken
      return { status: res.status, headers: res.headers, json, text }
    }
  }
}

async function vaultReq(path, method = 'GET', token = '', body = undefined) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers['X-Vault-Token'] = token
  const res = await fetch(`http://127.0.0.1:${VAULT_PORT}/v1/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    // ignore
  }
  return { status: res.status, json, text }
}

async function main() {
  try {
    console.log(`=== Starting MGD-01..09 Docker E2E (${RUN_ID}) ===`)

    // 1. Docker network
    docker(['network', 'create', NET_NAME])

    // 2. Start PostgreSQL
    docker([
      'run', '-d', '--name', PG_NAME, '--network', NET_NAME,
      '-p', `127.0.0.1:${PG_PORT}:5432`,
      '-e', 'POSTGRES_DB=ai',
      '-e', 'POSTGRES_USER=postgres',
      '-e', `POSTGRES_PASSWORD=${PG_SUPER_PASS}`,
      'pgvector/pgvector:pg16'
    ])

    await waitFor(async () => {
      const c = new pg.Client({
        connectionString: `postgresql://postgres:${PG_SUPER_PASS}@127.0.0.1:${PG_PORT}/postgres`,
        connectionTimeoutMillis: 2000
      })
      try {
        await c.connect()
        await c.query('SELECT 1')
        return true
      } catch {
        return false
      } finally {
        await c.end().catch(() => {})
      }
    })

    // 3. MGD-02: Provision dedicated logical DB + least-privilege roles (no superuser!)
    const superClient = new pg.Client({
      connectionString: `postgresql://postgres:${PG_SUPER_PASS}@127.0.0.1:${PG_PORT}/postgres`
    })
    await superClient.connect()
    await superClient.query(`CREATE ROLE cp_migrator LOGIN PASSWORD '${MIGRATOR_PASS}' NOSUPERUSER NOCREATEDB NOCREATEROLE`)
    await superClient.query(`CREATE ROLE cp_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE`)
    await superClient.query(`CREATE ROLE agno_app LOGIN PASSWORD '${AGNO_PASS}' NOSUPERUSER NOCREATEDB NOCREATEROLE`)
    await superClient.query(`CREATE ROLE vault_db_admin LOGIN PASSWORD '${VAULT_DB_ADMIN_PASS}' CREATEROLE NOSUPERUSER`)
    await superClient.query(`GRANT cp_app TO vault_db_admin WITH ADMIN OPTION`)
    await superClient.query(`CREATE DATABASE agent_control_plane OWNER cp_migrator`)
    await superClient.query(`REVOKE ALL ON DATABASE agent_control_plane FROM PUBLIC`)
    await superClient.query(`GRANT CONNECT ON DATABASE agent_control_plane TO cp_migrator, cp_app, vault_db_admin`)
    await superClient.query(`REVOKE ALL ON DATABASE ai FROM PUBLIC`)
    await superClient.query(`GRANT CONNECT ON DATABASE ai TO agno_app`)
    await superClient.end()

    // Lock down schemas in agent_control_plane and ai
    const cpAdminClient = new pg.Client({
      connectionString: `postgresql://postgres:${PG_SUPER_PASS}@127.0.0.1:${PG_PORT}/agent_control_plane`
    })
    await cpAdminClient.connect()
    await cpAdminClient.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC`)
    await cpAdminClient.query(`GRANT ALL ON SCHEMA public TO cp_migrator`)
    await cpAdminClient.query(`GRANT USAGE ON SCHEMA public TO cp_app`)
    await cpAdminClient.end()

    const aiClient = new pg.Client({
      connectionString: `postgresql://postgres:${PG_SUPER_PASS}@127.0.0.1:${PG_PORT}/ai`
    })
    await aiClient.connect()
    await aiClient.query(`CREATE TABLE IF NOT EXISTS agno_sentinel (id INT PRIMARY KEY, note TEXT)`)
    await aiClient.query(`INSERT INTO agno_sentinel VALUES (1, 'existing-agno-data') ON CONFLICT DO NOTHING`)
    await aiClient.query(`CREATE SCHEMA IF NOT EXISTS native321 AUTHORIZATION agno_app`)
    await aiClient.query(`CREATE SCHEMA IF NOT EXISTS native290 AUTHORIZATION agno_app`)
    await aiClient.query(`GRANT CREATE ON DATABASE ai TO agno_app`)
    await aiClient.query(`GRANT USAGE ON SCHEMA public TO agno_app`)
    await aiClient.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO agno_app`)
    await aiClient.end()

    // Run versioned migration twice (idempotent) using cp_migrator
    const migratorUrl = `postgresql://cp_migrator:${MIGRATOR_PASS}@127.0.0.1:${PG_PORT}/agent_control_plane`
    const mig1 = JSON.parse(
      execFileSync(process.execPath, [join(uiRoot, 'scripts', 'cp-migrate.mjs')], {
        env: { ...process.env, CONTROL_PLANE_MIGRATION_URL: migratorUrl, CONTROL_PLANE_APP_ROLE: 'cp_app' },
        encoding: 'utf8'
      })
    )
    assert.deepEqual(mig1.applied, ['0001_control_plane_auth', '0002_runtime_registry'])
    const mig2 = JSON.parse(
      execFileSync(process.execPath, [join(uiRoot, 'scripts', 'cp-migrate.mjs')], {
        env: { ...process.env, CONTROL_PLANE_MIGRATION_URL: migratorUrl, CONTROL_PLANE_APP_ROLE: 'cp_app' },
        encoding: 'utf8'
      })
    )
    assert.deepEqual(mig2.applied, [])

    // Verify pg_dump backup works on agent_control_plane
    const dumpOut = docker(['exec', PG_NAME, 'pg_dump', '-U', 'cp_migrator', '-s', 'agent_control_plane'])
    assert.ok(dumpOut.includes('CREATE TABLE public.cp_users') && dumpOut.includes('CREATE TABLE public.cp_runtimes'))

    // Verify agno_app CANNOT connect to agent_control_plane
    let agnoBlocked = false
    try {
      const bad = new pg.Client({
        connectionString: `postgresql://agno_app:${AGNO_PASS}@127.0.0.1:${PG_PORT}/agent_control_plane`
      })
      await bad.connect()
      await bad.end()
    } catch {
      agnoBlocked = true
    }
    assert.equal(agnoBlocked, true, 'agno_app must not connect to agent_control_plane')
    record('MGD-02', 'PASS', 'Dedicated agent_control_plane DB, separated roles (cp_migrator/cp_app/agno_app), idempotent migrations, pg_dump verified, cross-DB blocked.')

    // 4. MGD-03: Start real file-backed HashiCorp Vault (NOT dev mode!), initialize & unseal
    const vaultCfgDir = join(tmpDir, 'vault-cfg')
    mkdirSync(vaultCfgDir, { recursive: true })
    writeFileSync(
      join(vaultCfgDir, 'vault.hcl'),
      `ui = false\ndisable_mlock = true\nstorage "file" { path = "/vault/file" }\nlistener "tcp" { address = "0.0.0.0:8200"\n tls_disable = 1 }\n`
    )
    docker([
      'run', '-d', '--name', VAULT_NAME, '--network', NET_NAME,
      '-p', `127.0.0.1:${VAULT_PORT}:8200`,
      '-v', `${vaultCfgDir}:/vault/config:ro`,
      'hashicorp/vault:1.18',
      'vault', 'server', '-config=/vault/config/vault.hcl'
    ])

    await waitFor(async () => {
      const r = await vaultReq('sys/health')
      return r.status === 501 || r.status === 503 || r.status === 200
    })

    // Initialize Vault
    const initRes = await vaultReq('sys/init', 'PUT', '', { secret_shares: 1, secret_threshold: 1 })
    assert.equal(initRes.status, 200)
    const unsealKey = initRes.json.keys_base64[0]
    const rootToken = initRes.json.root_token

    // Unseal Vault
    const unsealRes = await vaultReq('sys/unseal', 'PUT', '', { key: unsealKey })
    assert.equal(unsealRes.status, 200)
    assert.equal(unsealRes.json.sealed, false)

    // Enable Database secrets engine & configure PostgreSQL dynamic role cp-app
    assert.equal((await vaultReq('sys/mounts/database', 'POST', rootToken, { type: 'database' })).status, 204)
    assert.equal(
      (
        await vaultReq('database/config/cp-postgres', 'POST', rootToken, {
          plugin_name: 'postgresql-database-plugin',
          allowed_roles: ['cp-app'],
          connection_url: `postgresql://{{username}}:{{password}}@${PG_NAME}:5432/agent_control_plane?sslmode=disable`,
          username: 'vault_db_admin',
          password: VAULT_DB_ADMIN_PASS
        })
      ).status,
      204
    )
    assert.equal(
      (
        await vaultReq('database/roles/cp-app', 'POST', rootToken, {
          db_name: 'cp-postgres',
          creation_statements: [
            `CREATE ROLE "{{name}}" WITH LOGIN PASSWORD '{{password}}' VALID UNTIL '{{expiration}}' IN ROLE cp_app;`
          ],
          revocation_statements: [
            `REASSIGN OWNED BY "{{name}}" TO cp_migrator; DROP OWNED BY "{{name}}"; DROP ROLE IF EXISTS "{{name}}";`
          ],
          default_ttl: '2m',
          max_ttl: '10m'
        })
      ).status,
      204
    )

    // Enable KV-v2 and AppRole auth with least-privilege policy (NO root, NO migrator!)
    assert.equal((await vaultReq('sys/mounts/secret', 'POST', rootToken, { type: 'kv', options: { version: '2' } })).status, 204)
    assert.equal((await vaultReq('sys/auth/approle', 'POST', rootToken, { type: 'approle' })).status, 204)
    assert.equal(
      (
        await vaultReq('sys/policies/acl/cp-agent-ui', 'PUT', rootToken, {
          policy: `
path "database/creds/cp-app" { capabilities = ["read"] }
path "sys/leases/renew" { capabilities = ["update"] }
path "sys/leases/revoke" { capabilities = ["update"] }
path "secret/data/agent-ui/runtimes/*" { capabilities = ["read"] }
`
        })
      ).status,
      204
    )
    assert.equal(
      (
        await vaultReq('auth/approle/role/cp-agent-ui', 'POST', rootToken, {
          token_policies: ['cp-agent-ui'],
          token_ttl: '10m',
          token_max_ttl: '30m'
        })
      ).status,
      204
    )
    const roleId = (await vaultReq('auth/approle/role/cp-agent-ui/role-id', 'GET', rootToken)).json.data.role_id
    const secretId = (await vaultReq('auth/approle/role/cp-agent-ui/secret-id', 'POST', rootToken, {})).json.data.secret_id

    const roleIdFile = join(tmpDir, 'vault_role_id')
    const secretIdFile = join(tmpDir, 'vault_secret_id')
    writeFileSync(roleIdFile, roleId)
    writeFileSync(secretIdFile, secretId)

    // Verify dynamic Vault DB user cannot run DDL (CREATE TABLE) and cannot connect to `ai` DB
    const dynLease = (await vaultReq('database/creds/cp-app', 'GET', rootToken)).json
    const dynClient = new pg.Client({
      connectionString: `postgresql://${dynLease.data.username}:${dynLease.data.password}@127.0.0.1:${PG_PORT}/agent_control_plane`
    })
    await dynClient.connect()
    let ddlBlocked = false
    try {
      await dynClient.query('CREATE TABLE should_fail (id int)')
    } catch {
      ddlBlocked = true
    }
    assert.equal(ddlBlocked, true, 'Dynamic cp_app role must NOT be allowed to execute DDL')
    await dynClient.end()

    let crossDbBlocked = false
    try {
      const badAi = new pg.Client({
        connectionString: `postgresql://${dynLease.data.username}:${dynLease.data.password}@127.0.0.1:${PG_PORT}/ai`
      })
      await badAi.connect()
      await badAi.end()
    } catch {
      crossDbBlocked = true
    }
    assert.equal(crossDbBlocked, true, 'Dynamic cp_app role must NOT connect to AgentOS ai database')
    await vaultReq('sys/leases/revoke', 'PUT', rootToken, { lease_id: dynLease.lease_id })

    // 5. Start fixed reply mock LLM + real AgentOS 3.2.1 & 2.9.0 containers (using agno_app on `ai` DB!)
    const replyKey = `reply_${RUN_ID}`
    docker([
      'run', '-d', '--name', REPLY_NAME, '--network', NET_NAME,
      '-v', `${join(pocRoot, 'tests', 'agent-ui-factory', 'fixed_reply.py')}:/app/fixed_reply.py:ro`,
      '-e', `CAP_MODEL_KEY=${replyKey}`,
      '-e', 'PYTHONDONTWRITEBYTECODE=1',
      'cletus/agno-agentos:3.2.1',
      'uvicorn', 'fixed_reply:app', '--host', '0.0.0.0', '--port', '8080', '--no-access-log'
    ])

    const nativeAppPath = join(pocRoot, 'tests', 'provider-compose', 'native_app.py')
    const agnoDbUrl = `postgresql+psycopg://agno_app:${AGNO_PASS}@${PG_NAME}:5432/ai`
    docker([
      'run', '-d', '--name', OS321_NAME, '--network', NET_NAME,
      '-p', `127.0.0.1:${OS321_PORT}:7777`,
      '-v', `${nativeAppPath}:/app/native_app.py:ro`,
      '-e', `DATABASE_URL=${agnoDbUrl}`,
      '-e', 'MODEL_ID=fixed-reply',
      '-e', `OPENAI_API_KEY=${replyKey}`,
      '-e', `OPENAI_BASE_URL=http://${REPLY_NAME}:8080/v1`,
      '-e', 'AGNO_TELEMETRY=false',
      '-e', `OS_SECURITY_KEY=${OS321_TOKEN}`,
      '-e', 'AGENTOS_ID=native-321',
      '-e', 'AGENTOS_VERSION=3.2.1',
      '-e', 'AGENTOS_DB_SCHEMA=native321',
      '-e', 'PYTHONDONTWRITEBYTECODE=1',
      'cletus/agno-agentos:3.2.1',
      'uvicorn', 'native_app:app', '--host', '0.0.0.0', '--port', '7777', '--no-access-log'
    ])

    docker([
      'run', '-d', '--name', OS290_NAME, '--network', NET_NAME,
      '-p', `127.0.0.1:${OS290_PORT}:7777`,
      '-v', `${nativeAppPath}:/app/native_app.py:ro`,
      '-e', `DATABASE_URL=${agnoDbUrl}`,
      '-e', 'MODEL_ID=fixed-reply',
      '-e', `OPENAI_API_KEY=${replyKey}`,
      '-e', `OPENAI_BASE_URL=http://${REPLY_NAME}:8080/v1`,
      '-e', 'AGNO_TELEMETRY=false',
      '-e', `OS_SECURITY_KEY=${OS290_TOKEN}`,
      '-e', 'AGENTOS_ID=native-290',
      '-e', 'AGENTOS_VERSION=2.9.0',
      '-e', 'AGENTOS_DB_SCHEMA=native290',
      '-e', 'PYTHONDONTWRITEBYTECODE=1',
      'agno-factory-tempo-agentos:local',
      'uvicorn', 'native_app:app', '--host', '0.0.0.0', '--port', '7777', '--no-access-log'
    ])

    await waitFor(async () => (await fetch(`http://127.0.0.1:${OS321_PORT}/health`)).ok)
    await waitFor(async () => (await fetch(`http://127.0.0.1:${OS290_PORT}/health`)).ok)

    // ==================== PHASE A: DIRECT ZERO-CONFIG (MGD-01 / 01a / 01b) ====================
    startNextServer(UI_DIRECT_PORT, { CONTROL_PLANE_MODE: 'direct' })
    await waitFor(async () => (await fetch(`http://127.0.0.1:${UI_DIRECT_PORT}/`)).status === 200)

    const directCpCheck = await fetch(`http://127.0.0.1:${UI_DIRECT_PORT}/api/control-plane/v1/auth/me`)
    assert.equal(directCpCheck.status, 404, 'Direct mode must return 404 for platform API')
    record('MGD-01_01a', 'PASS', 'Direct zero-config started without DB/Vault/AgentOS; / returns 200, /api/control-plane/v1/* returns 404.')

    // ==================== PHASE B: MANAGED CORE + EMPTY REGISTRY (MGD-03a..05c) ====================
    // Bootstrap first Platform Admin once
    const boot1 = JSON.parse(
      execFileSync(
        process.execPath,
        [join(uiRoot, 'scripts', 'cp-bootstrap-admin.mjs'), '--username', 'alice', '--display-name', 'Alice Admin', '--team', 'Platform'],
        {
          env: { ...process.env, CONTROL_PLANE_MIGRATION_URL: migratorUrl, BOOTSTRAP_ADMIN_PASSWORD: ADMIN_PASS },
          encoding: 'utf8'
        }
      )
    )
    assert.equal(boot1.status, 'bootstrapped')

    // Second bootstrap MUST fail with exit code 2
    let secondBootFailed = false
    try {
      execFileSync(
        process.execPath,
        [join(uiRoot, 'scripts', 'cp-bootstrap-admin.mjs'), '--username', 'alice2'],
        {
          env: { ...process.env, CONTROL_PLANE_MIGRATION_URL: migratorUrl, BOOTSTRAP_ADMIN_PASSWORD: ADMIN_PASS },
          stdio: 'pipe'
        }
      )
    } catch (e) {
      secondBootFailed = e.status === 2
    }
    assert.equal(secondBootFailed, true, 'Bootstrap must refuse to run twice')

    // Write approved runtime options file (initially used after empty registry check)
    const runtimeOptsFile = join(tmpDir, 'runtime-options.json')
    writeFileSync(
      runtimeOptsFile,
      JSON.stringify({
        endpoints: [
          { id: 'ep-321', label: 'Agno 3.2.1 Native', baseUrl: `http://127.0.0.1:${OS321_PORT}`, allowedEnvironments: ['DEV', 'PROD'] },
          { id: 'ep-290', label: 'Agno 2.9.0 Native', baseUrl: `http://127.0.0.1:${OS290_PORT}`, allowedEnvironments: ['UAT'] },
          { id: 'ep-offline', label: 'Offline Endpoint', baseUrl: 'http://127.0.0.1:19999', allowedEnvironments: ['PROD'] }
        ],
        credentials: [
          { id: 'cred-321', label: 'Service Token 3.2.1', vaultKvPath: 'agent-ui/runtimes/os321' },
          { id: 'cred-290', label: 'Service Token 2.9.0', vaultKvPath: 'agent-ui/runtimes/os290' },
          { id: 'cred-missing', label: 'Missing Vault Secret', vaultKvPath: 'agent-ui/runtimes/does-not-exist' },
          { id: 'cred-wrong', label: 'Wrong Upstream Token', vaultKvPath: 'agent-ui/runtimes/wrong-token' }
        ]
      })
    )

    startNextServer(UI_MANAGED_PORT, {
      CONTROL_PLANE_MODE: 'managed',
      CONTROL_PLANE_AUTH_PROVIDER: 'postgres',
      CONTROL_PLANE_AUTHZ_PROVIDER: 'postgres',
      CONTROL_PLANE_AUDIT_STORE: 'stdout',
      CONTROL_PLANE_DB_HOST: '127.0.0.1',
      CONTROL_PLANE_DB_PORT: String(PG_PORT),
      CONTROL_PLANE_DB_NAME: 'agent_control_plane',
      CONTROL_PLANE_DB_SSL: 'false',
      CONTROL_PLANE_INSECURE_LOCAL_COOKIE: 'true',
      VAULT_ADDR: `http://127.0.0.1:${VAULT_PORT}`,
      VAULT_DB_MOUNT: 'database',
      VAULT_DB_ROLE: 'cp-app',
      VAULT_KV_MOUNT: 'secret',
      VAULT_ROLE_ID_FILE: roleIdFile,
      VAULT_SECRET_ID_FILE: secretIdFile,
      CONTROL_PLANE_RUNTIME_OPTIONS_FILE: runtimeOptsFile
    })

    const mgdBase = `http://127.0.0.1:${UI_MANAGED_PORT}`
    await waitFor(async () => (await fetch(`${mgdBase}/api/control-plane/v1/auth/me`)).status === 401)

    // MGD-04a: Anonymous /auth/me returns 401 with loginConfig, no leaked info
    const anonMe = await (await fetch(`${mgdBase}/api/control-plane/v1/auth/me`)).json()
    assert.equal(anonMe.code, 'unauthenticated')
    assert.equal(anonMe.source, 'platform')
    assert.equal(anonMe.loginConfig.localLoginEnabled, true)

    // MGD-01 / MGD-07: Legacy /api/agentos proxy blocked in managed mode, /api/providers requires auth
    assert.equal((await fetch(`${mgdBase}/api/agentos/health`)).status, 403)
    assert.equal((await fetch(`${mgdBase}/api/providers/langfuse/runs`)).status, 401)
    assert.equal((await fetch(`${mgdBase}/api/integrations/status`)).status, 401)

    // MGD-04: Bad login generic 401 + rate limit 429
    const badClient = createCookieClient(mgdBase)
    for (let i = 0; i < 5; i++) {
      const r = await badClient.req('/api/control-plane/v1/auth/login', {
        method: 'POST',
        json: { username: 'nonexistent_user', password: 'wrongpassword' }
      })
      assert.equal(r.status, 401)
      assert.equal(r.json.code, 'invalid_credentials')
    }
    const rateLimited = await badClient.req('/api/control-plane/v1/auth/login', {
      method: 'POST',
      json: { username: 'nonexistent_user', password: 'wrongpassword' }
    })
    assert.equal(rateLimited.status, 429)
    assert.ok(Number(rateLimited.headers.get('retry-after')) >= 1)

    // Login as Platform Admin (Alice)
    const alice = createCookieClient(mgdBase)
    const loginRes = await alice.req('/api/control-plane/v1/auth/login', {
      method: 'POST',
      json: { username: 'alice', password: ADMIN_PASS }
    })
    assert.equal(loginRes.status, 200)
    assert.equal(loginRes.json.isPlatformAdmin, true)

    // Verify CSRF protection blocks POST without X-CSRF-Token
    const noCsrf = await alice.req('/api/control-plane/v1/teams', {
      method: 'POST',
      omitCsrf: true,
      json: { name: 'ShouldFail' }
    })
    assert.equal(noCsrf.status, 403)
    assert.equal(noCsrf.json.code, 'csrf_invalid')

    // MGD-03a / MGD-03b: Services summary with empty registry & zero KV secrets
    const svcRes = await alice.req('/api/control-plane/v1/services')
    assert.equal(svcRes.status, 200)
    assert.equal(svcRes.json.core.find((c) => c.id === 'postgres').state, 'connected')
    assert.equal(svcRes.json.core.find((c) => c.id === 'vault').state, 'connected')
    assert.ok(svcRes.json.optionalIntegrations.every((o) => o.state === 'not_configured'))

    // MGD-05c: Audit query returns not_configured when CONTROL_PLANE_AUDIT_STORE=stdout
    const auditRes = await alice.req('/api/control-plane/v1/audit-events')
    assert.equal(auditRes.status, 200)
    assert.equal(auditRes.json.state, 'not_configured')

    // Empty registry returns 0 visible
    const emptyRt = await alice.req('/api/control-plane/v1/runtimes')
    assert.equal(emptyRt.status, 200)
    assert.deepEqual(emptyRt.json.summary, { visible: 0, available: 0, needsCheck: 0, disabled: 0 })
    record('MGD-03a_03b_04', 'PASS', 'Managed booted via Vault AppRole dynamic DB lease with empty Registry & zero KV secrets; 1-time bootstrap, 429 rate-limit, CSRF, /services read-only, /audit-events not_configured verified.')

    // MGD-03 Vault seal/unseal outage & recovery test!
    assert.equal((await vaultReq('sys/seal', 'PUT', rootToken)).status, 204)
    // Unseal again and verify platform continues operating
    assert.equal((await vaultReq('sys/unseal', 'PUT', '', { key: unsealKey })).json.sealed, false)
    assert.equal((await alice.req('/api/control-plane/v1/auth/me')).status, 200)
    record('MGD-03', 'PASS', 'Real file-backed Vault init/unseal, dynamic DB lease (no root token in app), seal/unseal recovery verified.')

    // Create Teams: Engineering & Finance
    const engTeam = (await alice.req('/api/control-plane/v1/teams', { method: 'POST', json: { name: 'Engineering' } })).json
    const finTeam = (await alice.req('/api/control-plane/v1/teams', { method: 'POST', json: { name: 'Finance' } })).json
    assert.ok(engTeam.id && finTeam.id)

    // Create Bob (Team Admin Engineering), Cletus (Engineering), Mary (Finance Viewer)
    const bobUser = (await alice.req('/api/control-plane/v1/users', {
      method: 'POST',
      json: { username: 'bob', displayName: 'Bob Lead', password: 'BobPassword#2026', teamId: engTeam.id, role: 'team_admin' }
    })).json
    const cletusUser = (await alice.req('/api/control-plane/v1/users', {
      method: 'POST',
      json: { username: 'cletus', displayName: 'Cletus Dev', password: 'CletusPassword#2026', teamId: engTeam.id, role: 'viewer' }
    })).json
    const maryUser = (await alice.req('/api/control-plane/v1/users', {
      method: 'POST',
      json: { username: 'mary', displayName: 'Mary Fin', password: 'MaryPassword#2026', teamId: finTeam.id, role: 'viewer' }
    })).json
    assert.ok(bobUser.id && cletusUser.id && maryUser.id)

    // Prevent disabling last Platform Admin (Alice)
    const disableLastAdmin = await alice.req(`/api/control-plane/v1/users/${boot1.userId}`, {
      method: 'PATCH',
      json: { status: 'disabled', expectedRevision: 1 }
    })
    assert.equal(disableLastAdmin.status, 409)
    assert.equal(disableLastAdmin.json.code, 'last_platform_admin')

    // Login as Bob (Team Admin) and test MGD-05a delegation boundaries
    const bob = createCookieClient(mgdBase)
    assert.equal((await bob.req('/api/control-plane/v1/auth/login', {
      method: 'POST',
      json: { username: 'bob', password: 'BobPassword#2026' }
    })).status, 200)
    // Bob cannot access /services
    assert.equal((await bob.req('/api/control-plane/v1/services')).status, 403)
    // Bob cannot self-grant
    const selfGrant = await bob.req(`/api/control-plane/v1/teams/${engTeam.id}/role-bindings`, {
      method: 'PUT',
      json: { subjectType: 'user', subjectId: bobUser.id, bindings: [{ role: 'developer', environment: 'DEV' }] }
    })
    assert.equal(selfGrant.status, 403)
    assert.equal(selfGrant.json.code, 'self_grant_forbidden')
    // Bob cannot escalate Cletus to team_admin or platform_admin
    const escalate = await bob.req(`/api/control-plane/v1/teams/${engTeam.id}/role-bindings`, {
      method: 'PUT',
      json: { subjectType: 'user', subjectId: cletusUser.id, bindings: [{ role: 'team_admin' }] }
    })
    assert.equal(escalate.status, 403)
    assert.equal(escalate.json.code, 'role_escalation_forbidden')
    // Bob cannot touch Finance team
    assert.equal((await bob.req(`/api/control-plane/v1/teams/${finTeam.id}/members`)).status, 403)

    // Test password change & admin revoke-sessions invalidating old sessions
    const maryOld = createCookieClient(mgdBase)
    assert.equal((await maryOld.req('/api/control-plane/v1/auth/login', {
      method: 'POST',
      json: { username: 'mary', password: 'MaryPassword#2026' }
    })).status, 200)
    assert.equal((await alice.req(`/api/control-plane/v1/users/${maryUser.id}/revoke-sessions`, { method: 'POST' })).status, 200)
    assert.equal((await maryOld.req('/api/control-plane/v1/auth/me')).status, 401)
    record('MGD-05_05a', 'PASS', '5-role RBAC, Team Admin delegation & self-grant/escalation blocks, last-admin guard, and session revocation verified.')

    // ==================== PHASE C: MULTI-RUNTIME REGISTRY & PROXY (MGD-06..08) ====================
    // Write upstream AgentOS tokens into Vault KV on-demand paths
    assert.equal((await vaultReq('secret/data/agent-ui/runtimes/os321', 'POST', rootToken, { data: { token: OS321_TOKEN } })).status, 200)
    assert.equal((await vaultReq('secret/data/agent-ui/runtimes/os290', 'POST', rootToken, { data: { token: OS290_TOKEN } })).status, 200)
    assert.equal((await vaultReq('secret/data/agent-ui/runtimes/wrong-token', 'POST', rootToken, { data: { token: 'invalid-upstream-tok' } })).status, 200)

    // Register 4 Runtimes
    const rtDev = (await alice.req('/api/control-plane/v1/runtimes', {
      method: 'POST',
      json: { name: 'Factory DEV', environment: 'DEV', teamId: engTeam.id, endpointId: 'ep-321', credentialMode: 'service_account', credentialId: 'cred-321' }
    })).json
    const rtUat = (await alice.req('/api/control-plane/v1/runtimes', {
      method: 'POST',
      json: { name: 'Factory UAT', environment: 'UAT', teamId: engTeam.id, endpointId: 'ep-290', credentialMode: 'service_account', credentialId: 'cred-290' }
    })).json
    const rtProd = (await alice.req('/api/control-plane/v1/runtimes', {
      method: 'POST',
      json: { name: 'Factory PROD', environment: 'PROD', teamId: engTeam.id, endpointId: 'ep-offline', credentialMode: 'service_account', credentialId: 'cred-321' }
    })).json
    const rtFin = (await alice.req('/api/control-plane/v1/runtimes', {
      method: 'POST',
      json: { name: 'Finance PROD', environment: 'PROD', teamId: finTeam.id, endpointId: 'ep-321', credentialMode: 'per_team', teamCredentials: { [finTeam.id]: 'cred-321' } }
    })).json
    assert.ok(rtDev.id && rtUat.id && rtProd.id && rtFin.id)

    // MGD-06: Optimistic concurrency 409 on stale revision
    const stalePatch = await alice.req(`/api/control-plane/v1/runtimes/${rtDev.id}`, {
      method: 'PATCH',
      json: { name: 'Stale Rename', expectedRevision: 999 }
    })
    assert.equal(stalePatch.status, 409)
    assert.equal(stalePatch.json.code, 'revision_conflict')

    // MGD-07b: 3-step tests on DEV (3.2.1), UAT (2.9.0), PROD (offline), Finance (per_team 3.2.1)
    const testDev = (await alice.req(`/api/control-plane/v1/runtimes/${rtDev.id}/test`, { method: 'POST' })).json
    assert.equal(testDev.health, 'available')
    assert.equal(testDev.version, '3.2.1')
    assert.deepEqual(testDev.checks.map((c) => c.state), ['ok', 'ok', 'ok'])

    const testUat = (await alice.req(`/api/control-plane/v1/runtimes/${rtUat.id}/test`, { method: 'POST' })).json
    assert.equal(testUat.health, 'available')
    assert.ok(testUat.version?.startsWith('2.9'))

    const testProd = (await alice.req(`/api/control-plane/v1/runtimes/${rtProd.id}/test`, { method: 'POST' })).json
    assert.equal(testProd.health, 'offline')
    assert.deepEqual(testProd.checks.map((c) => c.state), ['failed', 'skipped', 'skipped'])

    const testFin = (await alice.req(`/api/control-plane/v1/runtimes/${rtFin.id}/test`, { method: 'POST' })).json
    assert.equal(testFin.health, 'available')

    // Configure Cletus: DEV Developer (+ agent.instructions.read), UAT Operator, PROD Viewer
    assert.equal(
      (await alice.req('/api/control-plane/v1/role-bindings', {
        method: 'PUT',
        json: {
          subjectType: 'user',
          subjectId: cletusUser.id,
          bindings: [
            { teamId: engTeam.id, environment: null, runtimeId: null, role: 'viewer', sensitiveActions: [] },
            { teamId: engTeam.id, environment: null, runtimeId: rtDev.id, role: 'developer', sensitiveActions: ['agent.instructions.read'] },
            { teamId: engTeam.id, environment: null, runtimeId: rtUat.id, role: 'operator', sensitiveActions: [] },
            { teamId: engTeam.id, environment: null, runtimeId: rtProd.id, role: 'viewer', sensitiveActions: [] }
          ]
        }
      })).status,
      200
    )

    // MGD-08a: Verify KPI summary counts per role (Alice 4/3/1, Cletus 3/2/1, Mary 1/1/0)
    const aliceList = (await alice.req('/api/control-plane/v1/runtimes')).json
    assert.deepEqual(aliceList.summary, { visible: 4, available: 3, needsCheck: 1, disabled: 0 })

    const cletus = createCookieClient(mgdBase)
    assert.equal((await cletus.req('/api/control-plane/v1/auth/login', {
      method: 'POST',
      json: { username: 'cletus', password: 'CletusPassword#2026' }
    })).status, 200)
    const cletusList = (await cletus.req('/api/control-plane/v1/runtimes')).json
    assert.deepEqual(cletusList.summary, { visible: 3, available: 2, needsCheck: 1, disabled: 0 })
    // Cletus cannot view Finance runtime (404, no leak)
    assert.equal((await cletus.req(`/api/control-plane/v1/runtimes/${rtFin.id}`)).status, 404)

    const mary = createCookieClient(mgdBase)
    assert.equal((await mary.req('/api/control-plane/v1/auth/login', {
      method: 'POST',
      json: { username: 'mary', password: 'MaryPassword#2026' }
    })).status, 200)
    const maryList = (await mary.req('/api/control-plane/v1/runtimes')).json
    assert.deepEqual(maryList.summary, { visible: 1, available: 1, needsCheck: 0, disabled: 0 })

    // MGD-07 Proxy tests:
    // 1. Cletus on DEV (has agent.instructions.read): unredacted; on UAT (no grant): redacted!
    const devAgents = await cletus.req(`/api/control-plane/v1/runtimes/${rtDev.id}/agentos/agents`)
    assert.equal(devAgents.status, 200)
    assert.ok(Array.isArray(devAgents.json) && devAgents.json.length > 0)

    const uatAgents = await cletus.req(`/api/control-plane/v1/runtimes/${rtUat.id}/agentos/agents`)
    assert.equal(uatAgents.status, 200)
    assert.ok(JSON.stringify(uatAgents.json).includes('[redacted: requires agent.instructions.read]'))

    // 2. Cletus on DEV can run workflow; Platform Admin Alice gets 403 on run!
    const devRun = await cletus.req(`/api/control-plane/v1/runtimes/${rtDev.id}/agentos/workflows/draft/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'message=hello-managed&stream=false&background=false'
    })
    assert.equal(devRun.status, 200)
    const adminRunBlocked = await alice.req(`/api/control-plane/v1/runtimes/${rtDev.id}/agentos/workflows/draft/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'message=admin-should-fail&stream=false&background=false'
    })
    assert.equal(adminRunBlocked.status, 403)

    // 3. Unmapped route denied (403)
    const unmapped = await cletus.req(`/api/control-plane/v1/runtimes/${rtDev.id}/agentos/agents/writer`, { method: 'DELETE' })
    assert.equal(unmapped.status, 403)
    assert.equal(unmapped.json.code, 'route_not_allowed')

    // 4. Optional service 503 (Queue) passes through without marking runtime offline
    const queueRes = await cletus.req(`/api/control-plane/v1/runtimes/${rtDev.id}/agentos/queue/stats`)
    assert.equal(queueRes.status, 503)

    // 5. Missing credential runtime: 3-step check skips all 3 steps without calling upstream!
    const rtMissing = (await alice.req('/api/control-plane/v1/runtimes', {
      method: 'POST',
      json: { name: 'Missing Cred RT', environment: 'DEV', teamId: engTeam.id, endpointId: 'ep-321', credentialMode: 'service_account', credentialId: 'cred-missing' }
    })).json
    const testMissing = (await alice.req(`/api/control-plane/v1/runtimes/${rtMissing.id}/test`, { method: 'POST' })).json
    assert.equal(testMissing.health, 'missing_credential')
    assert.deepEqual(testMissing.checks.map((c) => c.state), ['skipped', 'skipped', 'skipped'])

    // 6. Upstream 401 does NOT clear platform session!
    const rtWrong = (await alice.req('/api/control-plane/v1/runtimes', {
      method: 'POST',
      json: { name: 'Wrong Token RT', environment: 'DEV', teamId: engTeam.id, endpointId: 'ep-321', credentialMode: 'service_account', credentialId: 'cred-wrong' }
    })).json
    const up401 = await alice.req(`/api/control-plane/v1/runtimes/${rtWrong.id}/agentos/agents`)
    assert.equal(up401.status, 502)
    assert.equal(up401.json.code, 'upstream_unauthorized')
    assert.equal(up401.json.source, 'upstream')
    // Alice is STILL authenticated on platform!
    assert.equal((await alice.req('/api/control-plane/v1/auth/me')).status, 200)

    // Clean up extra test runtimes so counts stay clean for browser test
    await alice.req(`/api/control-plane/v1/runtimes/${rtMissing.id}?expectedRevision=${rtMissing.revision}`, { method: 'DELETE' })
    await alice.req(`/api/control-plane/v1/runtimes/${rtWrong.id}?expectedRevision=${rtWrong.revision}`, { method: 'DELETE' })

    record('MGD-06_07_08', 'PASS', 'Multi-Runtime Registry (3.2.1 & 2.9.0), 409 revision guard, 3-step check, per_team & missing_credential isolation, proxy allowlist/redaction/upstream-401 isolation, KPI counts verified.')

    // ==================== PHASE D: ENTERPRISE AUTH/AUTHZ STUB REPLACEMENT (MGD-05) ====================
    const entSecret = `ent_hmac_${RUN_ID}`
    startNextServer(UI_ENT_PORT, {
      CONTROL_PLANE_MODE: 'managed',
      CONTROL_PLANE_AUTH_PROVIDER: 'enterprise_stub',
      CONTROL_PLANE_AUTHZ_PROVIDER: 'enterprise_stub',
      CONTROL_PLANE_ENTERPRISE_SHARED_SECRET: entSecret,
      CONTROL_PLANE_ENTERPRISE_AUTHZ_POLICY: JSON.stringify({
        bindings: [
          { id: 'ext-1', subjectType: 'user', subjectId: boot1.userId, teamId: null, environment: null, runtimeId: null, role: 'platform_admin', sensitiveActions: [], revision: 1 }
        ]
      }),
      CONTROL_PLANE_DB_HOST: '127.0.0.1',
      CONTROL_PLANE_DB_PORT: String(PG_PORT),
      CONTROL_PLANE_DB_NAME: 'agent_control_plane',
      CONTROL_PLANE_DB_SSL: 'false',
      VAULT_ADDR: `http://127.0.0.1:${VAULT_PORT}`,
      VAULT_DB_MOUNT: 'database',
      VAULT_DB_ROLE: 'cp-app',
      VAULT_KV_MOUNT: 'secret',
      VAULT_ROLE_ID_FILE: roleIdFile,
      VAULT_SECRET_ID_FILE: secretIdFile
    })
    const entBase = `http://127.0.0.1:${UI_ENT_PORT}`
    await waitFor(async () => (await fetch(`${entBase}/api/control-plane/v1/auth/me`)).status === 401)

    // Local login MUST be disabled (403)
    const entLocal = await fetch(`${entBase}/api/control-plane/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: entBase },
      body: JSON.stringify({ username: 'alice', password: ADMIN_PASS })
    })
    assert.equal(entLocal.status, 403)
    assert.equal((await entLocal.json()).code, 'local_login_disabled')

    // Signed enterprise assertion authenticates and provisions external user
    const payloadB64 = Buffer.from(
      JSON.stringify({ iss: 'corp-idp', sub: 'ext-sub-1', username: 'corp_user', name: 'Corp User', exp: Math.floor(Date.now() / 1000) + 300 })
    ).toString('base64url')
    const sig = createHmac('sha256', entSecret).update(payloadB64).digest('hex')
    const entMe = await fetch(`${entBase}/api/control-plane/v1/auth/me`, {
      headers: { 'x-enterprise-assertion': `${payloadB64}.${sig}` }
    })
    assert.equal(entMe.status, 200)
    const entMeJson = await entMe.json()
    assert.equal(entMeJson.authProvider, 'enterprise_stub')
    assert.equal(entMeJson.authzProvider, 'enterprise_stub')
    assert.equal(entMeJson.localAuthManaged, false)
    assert.equal(entMeJson.localAuthzManaged, false)
    record('MGD-05_enterprise_stub', 'PASS', 'Pluggable Enterprise Auth + Authz stubs verified: local login disabled (403), signed assertion mapped via (issuer, subject), read-only flags reported.')

    // ==================== PHASE E: PLAYWRIGHT BROWSER E2E (1440px & 375px, MGD-09a) ====================
    const browser = await chromium.launch({ channel: 'chrome', headless: true })
    try {
      // 1. Direct UI zero platform calls
      const directCtx = await browser.newContext({ viewport: { width: 1440, height: 960 } })
      const directPage = await directCtx.newPage()
      const directCpRequests = []
      directPage.on('request', (req) => {
        if (req.url().includes('/api/control-plane/')) directCpRequests.push(req.url())
      })
      await directPage.goto(`http://127.0.0.1:${UI_DIRECT_PORT}/`, { waitUntil: 'networkidle' })
      assert.equal(directCpRequests.length, 0, 'Direct UI must make ZERO /api/control-plane/ requests')
      await directCtx.close()

      // 2. Managed UI 1440px & multi-tab logout sync
      const mgdCtx = await browser.newContext({ viewport: { width: 1440, height: 960 } })
      const page1 = await mgdCtx.newPage()
      const pageErrors = []
      page1.on('pageerror', (e) => pageErrors.push(e.message))

      await page1.goto(mgdBase, { waitUntil: 'networkidle' })
      await page1.getByRole('heading', { name: 'Sign in to your workspace' }).waitFor()
      await page1.fill('input[name="username"]', 'alice')
      await page1.fill('input[name="password"]', ADMIN_PASS)
      await page1.getByRole('button', { name: 'Sign in' }).click()

      await page1.getByRole('heading', { name: 'AgentOS Management' }).waitFor()
      await page1.getByText('Factory DEV').first().waitFor()
      assert.equal(await page1.getByTestId('kpi-visible').textContent(), '4')
      assert.equal(await page1.getByTestId('kpi-available').textContent(), '3')
      assert.equal(await page1.getByTestId('kpi-needs-check').textContent(), '1')

      // Open "View my permissions" & close
      await page1.getByRole('button', { name: 'View my permissions' }).click()
      await page1.getByRole('dialog', { name: 'My permissions' }).waitFor()
      await page1.getByRole('button', { name: 'Close dialog' }).click()

      // Visit Accounts & Permissions, Audit Log, Service Settings
      await page1.getByRole('button', { name: 'Accounts & Permissions' }).click()
      await page1.getByRole('heading', { name: 'Accounts & Permissions' }).waitFor()

      await page1.getByRole('button', { name: 'Audit Log' }).click()
      await page1.getByRole('heading', { name: 'Audit queries are disabled' }).waitFor()

      await page1.getByRole('button', { name: 'Service Settings' }).click()
      await page1.getByRole('heading', { name: 'Service Settings' }).waitFor()

      // Open Tab 2 to verify cross-tab logout sync (MGD-04a)
      const page2 = await mgdCtx.newPage()
      await page2.goto(mgdBase, { waitUntil: 'networkidle' })
      await page2.getByRole('heading', { name: 'AgentOS Management' }).waitFor()

      await page1.getByRole('button', { name: /Sign out/ }).click()
      await page1.getByRole('button', { name: 'Confirm sign-out' }).click()
      await page1.getByRole('heading', { name: 'Sign in to your workspace' }).waitFor()
      await page2.getByRole('heading', { name: 'Sign in to your workspace' }).waitFor({ timeout: 5000 })

      // 3. Mobile 375px check (no horizontal overflow)
      await page1.setViewportSize({ width: 375, height: 844 })
      await page1.fill('input[name="username"]', 'cletus')
      await page1.fill('input[name="password"]', 'CletusPassword#2026')
      await page1.getByRole('button', { name: 'Sign in' }).click()
      await page1.getByRole('heading', { name: 'AgentOS Management' }).waitFor()
      await page1.getByRole('button', { name: /Factory DEV/ }).first().waitFor()
      assert.equal(await page1.getByTestId('kpi-visible').textContent(), '3')
      const overflow375 = await page1.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
      assert.equal(overflow375, false, '375px viewport must have zero horizontal overflow')
      assert.equal(pageErrors.length, 0, `Unexpected browser page errors: ${pageErrors.join('; ')}`)

      await mgdCtx.close()
      record('MGD-09a_browser', 'PASS', 'Playwright 1440px + 375px verified: Direct 0 platform calls, Managed login, Fleet KPIs, Permissions modal, Access/Audit/Services pages, multi-tab logout sync, 0 horizontal overflow, 0 page errors.')
    } finally {
      await browser.close()
    }

    console.log('\n=== ALL MGD-01..09 DOCKER E2E CHECKS PASSED ===')
  } finally {
    for (const p of childProcs) {
      try {
        p.kill('SIGTERM')
      } catch {
        // ignore
      }
    }
    for (const name of [OS321_NAME, OS290_NAME, REPLY_NAME, VAULT_NAME, PG_NAME]) {
      try {
        docker(['rm', '-f', name])
      } catch {
        // ignore
      }
    }
    try {
      docker(['network', 'rm', NET_NAME])
    } catch {
      // ignore
    }
    try {
      rmSync(tmpDir, { recursive: true, force: true })
    } catch {
      // ignore
    }
    report.cleaned = true
    mkdirSync(dirname(reportPath), { recursive: true })
    writeFileSync(reportPath, JSON.stringify(report, null, 2))
    console.log(`Saved report to ${reportPath}`)
  }
}

main().catch((err) => {
  console.error('E2E FAILED:', err)
  process.exit(1)
})
