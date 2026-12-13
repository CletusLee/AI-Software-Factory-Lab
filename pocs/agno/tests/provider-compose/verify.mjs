// Real Docker Compose verification for PROV-05 (bidirectional independence & 3.2.1 <-> 2.9.0) + PROV-08 (live Langfuse v3).
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const pocDir = resolve(here, '../..')
const uiDir = resolve(pocDir, '../../agent-ui-delivery')
const outDir = resolve(pocDir, 'docs/agent-ui-cap-321')
const outFile = resolve(outDir, 'provider-compose-report.json')

const { chromium } = createRequire(resolve(uiDir, 'coverage/qa/package.json'))(
  'playwright-core'
)

const UI_ORIGIN = 'http://127.0.0.1:3000'
const NATIVE_321_ORIGIN = 'http://127.0.0.1:7856'
const FACTORY_321_ORIGIN = 'http://127.0.0.1:7857'
const NATIVE_290_ORIGIN = 'http://127.0.0.1:7858'
const LANGFUSE_ORIGIN = 'http://127.0.0.1:3101'

const hexKey = () => randomBytes(32).toString('hex')
const project = 'prov-compose-' + randomBytes(4).toString('hex')
const env = {
  ...process.env,
  COMPOSE_DISABLE_ENV_FILE: '1',
  CAP_DB_PASSWORD: hexKey(),
  CAP_MODEL_KEY: hexKey(),
  CAP_TEST_TOKEN: hexKey(),
  CAP_PUBLIC: hexKey(),
  CAP_SECRET: hexKey(),
  CAP_ENCRYPTION: hexKey(),
  CAP_SALT: hexKey(),
  CAP_SESSION: hexKey(),
  CAP_PASS: hexKey()
}

const agentHeaders = { Authorization: 'Bearer ' + env.CAP_TEST_TOKEN }

const report = {
  build: (await readFile(resolve(uiDir, '.next/BUILD_ID'), 'utf8')).trim(),
  checkedAt: new Date().toISOString(),
  project,
  browser: '',
  probes: {},
  requests: {},
  checks: []
}

const check = (label) => {
  report.checks.push(label)
  console.log('[PASS]', label)
}

const compose = (args, input) =>
  spawnSync('docker', ['compose', '-f', 'compose.yaml', '-p', project, ...args], {
    cwd: here,
    env,
    encoding: 'utf8',
    windowsHide: true,
    input,
    timeout: 240_000
  })

const fetchJson = async (url, options = {}) => {
  const response = await fetch(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(15_000)
  })
  const text = await response.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    // non-json response kept null
  }
  return { status: response.status, ok: response.ok, json, text, headers: response.headers }
}

const waitFor = async (url, attempts = 60) => {
  for (let i = 0; i < attempts; i += 1) {
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(4000) }).catch(() => null)
    if (res?.ok) {
      await res.body?.cancel()
      return
    }
    await res?.body?.cancel()
    await delay(1500)
  }
  throw new Error(`Readiness timeout for ${url}`)
}

const normalizePath = (pathname) =>
  pathname
    .replace(/\/(agents|teams|workflows|sessions)\/[^/]+/g, '/$1/{id}')
    .replace(/\/sessions\/\{id\}\/runs\/[^/]+/, '/sessions/{id}/runs/{id}')

const runStandaloneAgentOsChecks = async (stageLabel) => {
  // Verify pure native 3.2.1 & 2.9.0 operate with zero UI process running and zero /factory/* endpoints.
  for (const [label, origin, expectedVersion] of [
    ['native-321', NATIVE_321_ORIGIN, '3.2.1'],
    ['native-290', NATIVE_290_ORIGIN, '2.9.0']
  ]) {
    const unauth = await fetchJson(`${origin}/config`)
    assert.equal(unauth.status, 401, `${label} must require Bearer on /config`)

    const info = await fetchJson(`${origin}/info`, { headers: agentHeaders })
    assert.equal(info.status, 200)
    assert.equal(info.json.agno_version, expectedVersion)

    const noFactory = await fetchJson(`${origin}/factory/revision`, { headers: agentHeaders })
    assert.equal(noFactory.status, 404, `${label} must have no /factory/* routes`)

    const agents = await fetchJson(`${origin}/agents`, { headers: agentHeaders })
    assert.equal(agents.status, 200)
    assert.ok(Array.isArray(agents.json) && agents.json.some((a) => a.id === 'writer'))

    const workflows = await fetchJson(`${origin}/workflows`, { headers: agentHeaders })
    assert.equal(workflows.status, 200)
    assert.ok(Array.isArray(workflows.json) && workflows.json.some((w) => w.id === 'draft'))

    const runForm = new URLSearchParams({
      message: `${stageLabel} check`,
      stream: 'false',
      session_id: `i2-${label}-${Date.now()}`
    })
    const wfRun = await fetchJson(`${origin}/workflows/draft/runs`, {
      method: 'POST',
      headers: {
        ...agentHeaders,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: runForm.toString()
    })
    assert.equal(wfRun.status, 200, `${label} POST /workflows/draft/runs failed: ${wfRun.text}`)

    const sessions = await fetchJson(`${origin}/sessions?type=workflow`, { headers: agentHeaders })
    assert.equal(sessions.status, 200)
    report.probes[`${stageLabel}_${label}`] = {
      agnoVersion: info.json.agno_version,
      factoryRevisionStatus: noFactory.status,
      workflowRunStatus: wfRun.status,
      sessionsStatus: sessions.status
    }
  }
  check(`${stageLabel}: pure AgentOS 3.2.1 & 2.9.0 execute cleanly with zero /factory/* & zero UI`)
}

let stage = 'init'
let nextProc = null
let browser = null

await mkdir(outDir, { recursive: true })

try {
  stage = 'compose up'
  console.log('Starting ephemeral Compose project:', project)
  const up = compose(['up', '-d', '--pull', 'never'])
  if (up.status !== 0) {
    throw new Error(`docker compose up failed:\n${up.stdout}\n${up.stderr}`)
  }

  stage = 'wait containers'
  await Promise.all([
    waitFor(`${NATIVE_321_ORIGIN}/health`),
    waitFor(`${FACTORY_321_ORIGIN}/health`),
    waitFor(`${NATIVE_290_ORIGIN}/health`),
    waitFor(`${LANGFUSE_ORIGIN}/api/public/health`)
  ])
  check('All 3 AgentOS containers (3.2.1 native, 3.2.1 factory, 2.9.0 native) and Langfuse v3 are healthy')

  // I2 Pre-UI: verify AgentOS before any UI server starts.
  stage = 'I2 before UI'
  await runStandaloneAgentOsChecks('I2_before_ui')

  // Wait for Langfuse project bootstrap via factory-321 Python SDK, then seed dataset & A/B runs.
  stage = 'seed langfuse'
  const ready = compose([
    'exec',
    '-T',
    'factory-321',
    'python',
    '-c',
    `from langfuse import get_client
from time import sleep
for _ in range(45):
    try:
        d = get_client().api.datasets.list(page=1, limit=100)
        break
    except Exception:
        sleep(1)
else:
    raise SystemExit(1)`
  ])
  assert.equal(ready.status, 0, `Langfuse readiness check failed: ${ready.stderr}`)

  const seedScript = await readFile(resolve(pocDir, 'tests/agent-ui-factory/seed.py'), 'utf8')
  const seed = compose(
    ['exec', '-T', '-e', 'LANGFUSE_TRACING_ENABLED=true', '-e', 'CAP_TEMPORARY=yes', 'factory-321', 'python', '-'],
    seedScript
  )
  assert.equal(seed.status, 0, `Langfuse seed failed: ${seed.stderr}`)
  report.probes.langfuseSeedSdk = seed.stdout.match(/SDK ([\d.]+)/)?.[1] ?? 'unknown'
  check('Real Langfuse v3 seeded with Synthetic comparison + Review A/B runs')

  // Start standalone Next.js production UI with Langfuse server-side env vars pointing at 127.0.0.1:3101.
  stage = 'start agent-ui-delivery'
  nextProc = spawn(
    process.execPath,
    [resolve(uiDir, 'node_modules/next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', '3000'],
    {
      cwd: uiDir,
      stdio: 'ignore',
      windowsHide: true,
      env: {
        ...process.env,
        NEXT_TELEMETRY_DISABLED: '1',
        LANGFUSE_HOST: LANGFUSE_ORIGIN,
        LANGFUSE_PUBLIC_KEY: `pk-lf-${env.CAP_PUBLIC}`,
        LANGFUSE_SECRET_KEY: `sk-lf-${env.CAP_SECRET}`,
        LANGFUSE_PROJECT_URL: `${LANGFUSE_ORIGIN}/project/cap-check`
      }
    }
  )
  await waitFor(UI_ORIGIN, 30)
  assert.equal(nextProc.exitCode, null)

  // Wait until Next.js server-side /api/providers/langfuse/runs sees all 10 outputs, 9 scores, 10 traces from async Langfuse worker.
  stage = 'wait langfuse ingestion via /api/providers/langfuse'
  const lfDeadline = Date.now() + 75_000
  let synced = false
  while (Date.now() < lfDeadline) {
    const runsRes = await fetchJson(`${UI_ORIGIN}/api/providers/langfuse/runs?project=cap-check`)
    if (runsRes.status === 200 && Array.isArray(runsRes.json?.data) && runsRes.json.data.length === 2) {
      const a = runsRes.json.data.find((r) => r.name === 'Review A + sample')
      const b = runsRes.json.data.find((r) => r.name === 'Review B + sample')
      if (a && b) {
        const [dA, dB] = await Promise.all([
          fetchJson(`${UI_ORIGIN}/api/providers/langfuse/runs/${encodeURIComponent(a.dataset_name)}/${encodeURIComponent(a.name)}`),
          fetchJson(`${UI_ORIGIN}/api/providers/langfuse/runs/${encodeURIComponent(b.dataset_name)}/${encodeURIComponent(b.name)}`)
        ])
        const allItems = [...(dA.json?.items || []), ...(dB.json?.items || [])]
        const outputs = allItems.filter((item) => item.actual_output != null).length
        const scores = allItems.reduce((n, item) => n + (item.scores?.length || 0), 0)
        const traces = new Set(allItems.filter((i) => i.trace_id && i.trace_url).map((i) => i.trace_id)).size
        if (outputs === 10 && scores === 9 && traces === 10) {
          report.probes.langfuseProviderCounts = { outputs, scores, traces }
          synced = true
          break
        }
      }
    }
    await delay(3000)
  }
  assert.ok(synced, 'Timed out waiting for real Langfuse ingestion through /api/providers/langfuse/runs')
  check('UI /api/providers/langfuse server adapter read 10 outputs, 9 scores, 10 traces from real Langfuse v3')

  // Launch Chrome Playwright for I1, PROV-08 live A/B, I4, I3 (3.2.1 <-> 2.9.0 + Manifest + Legacy).
  stage = 'browser E2E'
  browser = await chromium.launch({ channel: 'chrome' })
  report.browser = browser.version()

  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(20_000)
  const pageErrors = []
  const hostCalls = []
  const providerApiCalls = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('request', (req) => {
    const u = new URL(req.url())
    if (u.origin === UI_ORIGIN && u.pathname.startsWith('/api/providers/')) {
      assert.notEqual(
        req.headers().authorization,
        agentHeaders.Authorization,
        'AgentOS Bearer token must never be sent to /api/providers/*'
      )
      providerApiCalls.push({ method: req.method, path: u.pathname })
    }
    if ([NATIVE_321_ORIGIN, FACTORY_321_ORIGIN, NATIVE_290_ORIGIN].includes(u.origin)) {
      hostCalls.push({
        origin: u.origin,
        method: req.method,
        path: u.pathname,
        workHeader: req.headers()['x-agno-work-id'] || null,
        scenarioHeader: req.headers()['x-agno-scenario-id'] || null
      })
    }
  })

  const nav = (title) =>
    page.locator('nav[aria-label="Workspace"]:visible').getByText(title, { exact: true }).first().click()

  const addAndSwitchConnection = async (name, targetOrigin) => {
    if (!page.url().startsWith(UI_ORIGIN)) {
      await page.goto(`${UI_ORIGIN}/?view=control`)
    } else {
      await nav('Control Plane')
    }
    await page.getByRole('button', { name: 'Add AgentOS' }).first().click()
    const dialog = page.locator('dialog[open]')
    await dialog.getByLabel('Connection name').fill(name)
    await dialog.getByLabel('AgentOS URL').fill(targetOrigin)
    await dialog.locator('input[type=password]').fill(env.CAP_TEST_TOKEN)
    await dialog.getByRole('button', { name: 'Save & switch' }).click()
    await dialog.waitFor({ state: 'hidden' })
  }

  // Case A: Pure Native 3.2.1 (I1)
  stage = 'I1 pure native 3.2.1'
  await addAndSwitchConnection('Native 3.2.1 Live', NATIVE_321_ORIGIN)
  await page.getByRole('heading', { name: 'Metadata & Provider Sources' }).waitFor()
  await nav('Agents')
  await page.getByText('Workflow references · 1').waitFor()
  await page.getByText('Source: Frontend Derived · coverage: complete.').waitFor()
  await nav('Workflows')
  await page.getByRole('button', { name: 'Run workflow' }).click()
  assert.equal(await page.locator('#workflow-run-work-item').count(), 0)
  await page.locator('#workflow-run-message').fill('Hello native 3.2.1 compose')
  await page.getByRole('button', { name: 'Run once' }).click()
  await page.getByText(/^Run ID: /).waitFor({ timeout: 30_000 })
  await page.getByText(/completed/i).first().waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  assert.equal(
    hostCalls.filter((c) => c.origin === NATIVE_321_ORIGIN && c.path.startsWith('/factory/')).length,
    0,
    'Pure Native 3.2.1 must receive 0 /factory/* calls'
  )
  assert.equal(
    hostCalls.filter(
      (c) =>
        c.origin === NATIVE_321_ORIGIN &&
        c.method === 'POST' &&
        (c.workHeader || c.scenarioHeader)
    ).length,
    0,
    'Pure Native 3.2.1 POST must omit X-Agno-* headers'
  )
  check('I1 live: pure AgentOS 3.2.1 lists components, derives workflow ref, executes native workflow run (0 /factory/*)')

  // Case B: PROV-08 Real Langfuse v3 via Provider Server Adapter on Native 3.2.1
  stage = 'PROV-08 live Langfuse A/B'
  await nav('Control Plane')
  await page.getByLabel('Source for Experiments (Langfuse A/B)').selectOption('provider')
  await nav('Observe')
  await page.getByRole('tab', { name: 'Evaluations' }).click()
  await page.getByRole('tab', { name: 'Langfuse A/B Comparison' }).click()
  await page.getByText('4 / 6').waitFor()
  await page.getByText('A → B mean · 3 numeric pairs').waitFor()
  await page.getByText('0.667 → 0.667').waitFor()
  await page.getByRole('button', { name: 'Improves', exact: true }).click()
  await page.getByText('A answer for Improves').waitFor()
  await page.getByText('B answer for Improves').waitFor()
  const domText = await page.locator('body').innerText()
  assert.equal(domText.includes(env.CAP_SECRET), false, 'Langfuse secret key must never appear in browser DOM')
  assert.equal(domText.includes(env.CAP_TEST_TOKEN), false, 'AgentOS bearer must never appear in DOM')
  await page.setViewportSize({ width: 375, height: 844 })
  const lfMobileWidth = await page.evaluate(() => document.documentElement.scrollWidth)
  assert.ok(lfMobileWidth <= 375, `375px Langfuse A/B overflow: ${lfMobileWidth}`)
  await page.setViewportSize({ width: 1440, height: 960 })
  check('PROV-08 live: Next.js /api/providers/langfuse renders real Langfuse v3 A/B comparison on pure native AgentOS')

  // Case I4: disable Experiments Provider -> reverts cleanly to native without leaving requests
  stage = 'I4 disable optional provider'
  await nav('Control Plane')
  await page.getByLabel('Source for Experiments (Langfuse A/B)').selectOption('native')
  const countBeforeDisable = providerApiCalls.length
  await nav('Observe')
  await page.getByRole('tab', { name: 'Evaluations' }).click()
  assert.equal(await page.getByRole('tab', { name: 'Langfuse A/B Comparison' }).count(), 0)
  assert.equal(providerApiCalls.length, countBeforeDisable, 'Disabling Provider must stop /api/providers/* requests')
  check('I4 live: disabling Experiments Provider hides A/B tab and stops provider requests without affecting native')

  // Case I3: Switch live AgentOS 3.2.1 -> Agno 2.9.0 -> back to 3.2.1, then test Factory 3.2.1 with Manifest vs Legacy
  stage = 'I3 cross-version 3.2.1 <-> 2.9.0'
  await addAndSwitchConnection('Native 2.9.0 Live', NATIVE_290_ORIGIN)
  await nav('System')
  await page.getByText('2.9.0').first().waitFor()
  await nav('Agents')
  await page.getByText('Workflow references · 1').waitFor()
  await nav('Workflows')
  await page.getByRole('button', { name: 'Run workflow' }).click()
  await page.locator('#workflow-run-message').fill('Hello native 2.9.0 compose')
  await page.getByRole('button', { name: 'Run once' }).click()
  await page.getByText(/^Run ID: /).waitFor({ timeout: 30_000 })
  await page.getByText(/completed/i).first().waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  assert.equal(
    hostCalls.filter((c) => c.origin === NATIVE_290_ORIGIN && c.path.startsWith('/factory/')).length,
    0,
    'Pure Native 2.9.0 must receive 0 /factory/* calls'
  )

  // Roll back to Native 3.2.1 via Connections switcher button in that connection row
  await nav('Control Plane')
  await page
    .locator('.cp-row')
    .filter({ hasText: 'Native 3.2.1 Live' })
    .getByRole('button', { name: 'Switch', exact: true })
    .click()
  await nav('System')
  await page.getByText('3.2.1').first().waitFor()
  check('I3 live: switched cleanly across Agno 3.2.1 -> Agno 2.9.0 -> Agno 3.2.1 without rebuild or restarts')

  // Also test live POC Factory 3.2.1 with Manifest first (0 /factory/*), then Legacy (/factory/*)
  stage = 'Factory 3.2.1 Manifest vs Legacy'
  await addAndSwitchConnection('Factory 3.2.1 Live', FACTORY_321_ORIGIN)
  const manifestFile = resolve(pocDir, 'docs/examples/manifest-v1.factory.json')
  const manifestInput = page.locator('input[type="file"][accept=".json,application/json"]').first()
  await manifestInput.setInputFiles(manifestFile)
  await page.getByLabel('Source for Skills catalog').selectOption('manifest')
  await nav('Tools')
  await page.getByRole('button', { name: 'Skills' }).click()
  assert.equal(
    hostCalls.filter((c) => c.origin === FACTORY_321_ORIGIN && c.path.startsWith('/factory/')).length,
    0,
    'Manifest mode on Factory server must still send 0 /factory/* requests'
  )

  await nav('Control Plane')
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
  const editDialog = page.locator('dialog[open]')
  await editDialog.locator('summary').click()
  await editDialog.getByLabel('/factory/work-items', { exact: true }).check()
  await editDialog.getByRole('button', { name: /Save/ }).click()
  await editDialog.waitFor({ state: 'hidden' })
  await page.getByLabel('Source for Work items').selectOption('legacy')
  await nav('Workflows')
  await page.getByRole('button', { name: 'Run workflow' }).click()
  await page.locator('#workflow-run-work-item').locator('option').nth(1).waitFor({ state: 'attached' })
  assert.ok(
    hostCalls.some((c) => c.origin === FACTORY_321_ORIGIN && c.path === '/factory/work-items'),
    'Legacy mode should query /factory/work-items only after explicit opt-in'
  )
  check('I3/PROV-03/06 live: Manifest mode uses 0 /factory/* and Legacy /factory/work-items works on opt-in')

  assert.deepEqual(pageErrors, [], `Uncaught page errors: ${pageErrors.join('; ')}`)
  report.requests.hostSummary = [NATIVE_321_ORIGIN, NATIVE_290_ORIGIN, FACTORY_321_ORIGIN].map((orig) => ({
    origin: orig,
    total: hostCalls.filter((c) => c.origin === orig).length,
    factoryCalls: hostCalls.filter((c) => c.origin === orig && c.path.startsWith('/factory/')).length
  }))

  // Stop Next.js UI completely, then re-verify I2 (AgentOS still executes independently).
  stage = 'I2 after UI stop'
  await browser.close()
  browser = null
  if (nextProc && nextProc.exitCode === null) {
    nextProc.kill()
    await delay(1000)
  }
  await runStandaloneAgentOsChecks('I2_after_ui_stopped')

  report.status = 'PASS'
} catch (error) {
  report.status = 'FAIL'
  report.failedStage = stage
  report.error = String(error?.message || error)
  console.error('FAILED at stage:', stage, error)
  const states = compose(['ps', '-a', '--format', '{{.Service}}: {{.State}} {{.Health}} {{.ExitCode}}'])
  console.error(states.stdout)
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => {
    process.exitCode = 1
  })
  if (nextProc && nextProc.exitCode === null) nextProc.kill()
  const down = compose(['down', '-v', '--timeout', '5'])
  report.cleaned = down.status === 0
  if (!report.cleaned) {
    console.error('Failed to clean temporary compose project:', project, down.stderr)
    process.exitCode = 1
  }
  await writeFile(outFile, JSON.stringify(report, null, 2) + '\n')
  console.log('Report written to', outFile, 'status=', report.status, 'cleaned=', report.cleaned)
}
