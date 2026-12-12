// Node 22 and an installed Chrome. See README.md for local prerequisites.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const ui = resolve(here, '../../../../agent-ui-delivery')
const release = resolve(ui, process.env.CAP_UI_BUILD || '.')
const out = resolve(here, '../../docs/agent-ui-cap-321')
const { chromium } = createRequire(resolve(ui, 'coverage/qa/package.json'))('playwright-core')
const origin = 'http://127.0.0.1:3000'
const full = 'http://127.0.0.1:7846'
const limited = 'http://127.0.0.1:7847'
const key = () => randomBytes(32).toString('hex')
const project = 'cap-factory-' + randomBytes(5).toString('hex')
const env = { ...process.env, COMPOSE_DISABLE_ENV_FILE:'1' }
for (const name of ['DB_PASSWORD','PUBLIC','SECRET','ENCRYPTION','SALT','SESSION','PASS','TEST_TOKEN'])
  env['CAP_' + name] = key()
const headers = { Authorization: 'Bearer ' + env.CAP_TEST_TOKEN }
const report = {
  build: (await readFile(resolve(release, '.next/BUILD_ID'), 'utf8')).trim(),
  checkedAt: new Date().toISOString(), browser: '', probes: {}, requests: {}, checks: []
}
const withExperiments = process.argv.includes('--experiments')
const withStreams = process.argv.includes('--streams')
assert(!(withExperiments && withStreams), 'Run fixture suites separately')
const streams = withStreams ? await import('./streams.mjs') : null
if (withStreams) env.CAP_MODEL_KEY = key()
const profile = withExperiments ? ['--profile', 'experiments'] : []
const overlay = withStreams ? ['-f','compose.streams.yaml'] : []
const tools = (args, input) => spawnSync('docker', ['compose','-f','compose.yaml',...overlay,'-p',project,...profile,...args],
  { cwd: here, env, encoding:'utf8', windowsHide:true, input, timeout:240000 })
const check = (label) => { report.checks.push(label); console.log(label) }
const get = (url, options = {}) => fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(5000) })
async function waitFor(url, options = {}, attempts = 50) {
  for (let i=0; i<attempts; i++) {
    const response = await get(url,options).catch(() => null)
    if (response?.ok) return response
    await response?.body?.cancel()
    await delay(1500)
  }
  throw Error('Readiness timeout')
}

const specs = ['agents', 'teams', 'workflows', 'catalog', 'work-items', 'revision', 'experiments']
const titles = ['Agent definitions','Team definitions','Workflow definitions','Skills','Work items','Definition revision','Langfuse A/B']
let stage = 'Setup'
let browser, next, directReport
async function run(name, target, extensions, expectExperiments) {
  stage = name + ' connection'
  const page = await browser.newPage({ viewport: {width:1440,height:960} })
  page.setDefaultTimeout(20000)
  const errors = []
  const requests = report.requests[name] = {}
  const posts = []
  const seen = new Set()
  const nav = title => page.locator('nav[aria-label="Workspace"]:visible').getByText(title,{exact:true}).click()
  const click = title => page.getByRole('button',{ name:title,exact:true }).first().click()
  page.on('pageerror', () => errors.push('Page error'))
  page.on('request',request => {
    const {origin:server,pathname} = new URL(request.url())
    if (server !== target) {
      if (request.headers().authorization === headers.Authorization) errors.push('Credential sent to wrong origin')
      return
    }
    if (request.method() === 'POST' && withStreams) posts.push(pathname)
    else if (request.method() !== 'GET') errors.push('Unexpected method')
    const auth = request.headers().authorization
    if (['/health','/info'].includes(pathname) ? auth : auth !== headers.Authorization) errors.push('Unexpected credential scope')
    if (pathname.startsWith('/factory/') && !extensions.includes(pathname.split('/')[2])) errors.push('Unselected extension')
  })
  page.on('response',response => {
    const {origin:server,pathname} = new URL(response.url())
    if (server !== target) return
    const path = pathname.replace(/\/(agents|teams|workflows|sessions)\/[^/]+/g,'/$1/{id}')
      .replace(/\/sessions\/\{id\}\/runs\/[^/]+/, '/sessions/{id}/runs/{id}')
      .replace(/\/experiments\/runs\/.+/, '/experiments/runs/{dataset}/{run}')
    const label = [response.request().method(), path, response.status()].join(' ')
    requests[label] = (requests[label] ?? 0) + 1
    if (pathname.startsWith('/factory/')) {
      const key = pathname.split('/')[2]
      seen.add(key)
      if (response.status() !== (key === 'experiments' ? expectExperiments : 200)) errors.push('Unexpected extension status')
    }
  })
  await page.goto(origin + '/?view=control')
  const dialog = page.locator('dialog[open]')
  await page.locator('.cp-title').getByText('Add AgentOS').click()
  await dialog.getByLabel('Connection name').fill(name)
  await dialog.getByLabel('AgentOS URL').fill(target)
  await dialog.locator('input[type=password]').fill(env.CAP_TEST_TOKEN)
  if (extensions.length) {
    await dialog.locator('summary').click()
    for (const key of extensions) await dialog.getByLabel('/factory/'+key,{exact:true}).check()
  }
  await click('Save & switch')
  await dialog.waitFor({state:'hidden'})
  stage = name + ' definitions'
  const all = extensions.length === specs.length
  await nav('Agents')
  const panel = page.locator('[aria-label="Selected component"]')
  await panel.getByText('AgentOS runtime',{exact:true}).waitFor()
  if (extensions.includes('agents')) await panel.getByText('Agent instructions',{exact:true}).waitFor()
  await click('Teams')
  if (extensions.includes('teams')) await panel.getByText('Team instructions',{exact:true}).waitFor()
  stage = name + ' catalog'
  await nav('Tools')
  if (extensions.includes('catalog')) {
    await click('Skills')
    await page.getByText(/^Factory snapshot/).first().waitFor()
  } else assert.equal(await page.getByRole('button',{name:'Skills',exact:true}).count(),0)
  stage = name + ' workflow'
  await nav('Workflows')
  if (all) await page.getByText(/^Revision [a-f0-9]+$/).first().waitFor()
  await click('Run workflow')
  await page.locator('#workflow-run-message').waitFor()
  const items = page.locator('#workflow-run-work-item')
  if (all) await items.locator('option').nth(1).waitFor({state:'attached'})
  else assert.equal(await items.count(),0)
  await click('Close')
  stage = name + ' evaluations'
  await nav('Observe')
  await page.getByRole('tab',{name:'Evaluations',exact:true}).click()
  const experiments = page.getByRole('tab',{name:'Langfuse A/B Comparison',exact:true})
  if (extensions.length === 1 && extensions[0] === 'experiments') {
    await experiments.click()
    const { compare } = await import('./compare.mjs')
    await compare({page, report, check, out})
    assert.deepEqual(seen,new Set(extensions))
    assert.deepEqual(errors,[])
    await page.close()
    check('Experiments only, read-only AgentOS requests')
    return
  } else if (all) {
    await experiments.click()
    await page.getByText(expectExperiments === 200 ? /0 matching runs/ : /experiment runs \(503\)/).waitFor()
    if (expectExperiments === 503) {
      assert.equal(await page.getByText(/0 matching runs/).count(),0)
      await page.getByRole('button',{name:'Retry',exact:true}).first().waitFor()
    }
    await page.getByRole('tab',{name:'AgentOS Evaluations',exact:true}).waitFor()
    await page.setViewportSize({width:375,height:844})
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (!withStreams) await page.screenshot({ path: resolve(out,'factory-experiments-'+expectExperiments+'.png') })
    await page.setViewportSize({width:1440,height:960})
  } else assert.equal(await experiments.count(),0)
  stage = name + ' capabilities'
  await nav('System')
  await page.getByRole('link',{name:'Capabilities',exact:true}).click()
  const inspector = page.locator('#capabilities')
  await inspector.waitFor()
  for (const [index,key] of specs.entries()) {
    stage = name + ' inspector ' + key
    const card = inspector.locator('li').filter({ has:page.getByRole('heading',{name:titles[index],exact:true}) })
    const state = !extensions.includes(key) ? 'Extension off' : key === 'experiments' && expectExperiments === 503 ? 'Error' : 'Available'
    await card.getByText(state,{exact:true}).waitFor()
  }
  assert(!(await inspector.innerText()).includes(env.CAP_TEST_TOKEN))
  if (withStreams) {
    await streams.runMatrix({page, target, name, posts, report, check, nav, click, all,
      step: value => { stage = name+' '+value }})
  }
  assert.deepEqual(seen,new Set(extensions))
  assert.deepEqual(errors,[])
  await page.close()
  check(name + ' passed, ' + seen.size + ' extension groups, ' + (withStreams ? 'three isolated runs' : 'no writes'))
}

await mkdir(out,{recursive:true})
try {
  console.log('Temporary Compose project', project)
  assert.equal(tools(['up','-d','--pull','never']).status,0)
  next = spawn(process.execPath,[resolve(ui,'node_modules/next/dist/bin/next'),'start','-H','127.0.0.1','-p','3000'],
    {cwd:release, stdio:'ignore',windowsHide:true,env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'}})
  stage = 'Local Direct build and AgentOS'
  await Promise.all([waitFor(origin),waitFor(full+'/health'),waitFor(limited+'/health')])
  assert.equal(next.exitCode,null)
  assert.equal((await get(full+'/config')).status,401)
  assert.equal((await get(full+'/factory/experiments/runs')).status,401)
  const info = await (await get(full+'/info')).json()
  assert.equal(info.agno_version,'3.2.1')
  report.probes.version = info.agno_version
  const preflight = await get(full+'/config',{ method:'OPTIONS', headers:{
    Origin:origin,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'authorization'
  }})
  assert.equal(preflight.status,200)
  assert.equal(preflight.headers.get('access-control-allow-origin'),origin)
  report.probes.cors = preflight.status
  report.probes.unauthenticatedConfig = 401
  report.probes.unauthenticatedExperiments = 401
  check('AgentOS 3.2.1 and CORS verified')
  browser = await chromium.launch({channel:'chrome'})
  report.browser = browser.version()
  if (!withStreams) {
    await run('Native only',limited,[],null)
    await run('Catalog only',limited,['catalog'],null)
    await run('Missing Langfuse',limited,specs,503)
  } else {
    stage = 'Verify isolated model and workflow steps'
    streams.verifyFixture(tools,report)
    await run('Off',full,[],null)
    await run('Partial',full,['agents','teams','workflows'],null)
  }
  stage = 'Isolated Langfuse empty project'
  // Wait for migrations and project setup separately. The POC's first
  // Langfuse request must be driven by the browser, after server readiness.
  const ready = tools(['exec','-T','agent','python','-c',
    `from langfuse import get_client
from time import sleep
for attempt in range(40):
    try:
        datasets=get_client().api.datasets.list(page=1,limit=100)
        break
    except Exception:
        sleep(1)
else:
    raise SystemExit(1)
assert len(datasets.data)==0`])
  assert.equal(ready.status,0)
  console.log('Empty Langfuse project ready')
  const experimentUrl = full+'/factory/experiments/runs'
  if (withStreams) {
    await run('Full',full,specs,200)
    stage = 'Compare all nine runs'
    streams.verifyParity(tools,report,check)
  } else await run('All extensions',full,specs,200)
  stage = 'Verify experiment counts'
  const listing = await get(experimentUrl,{headers})
  assert.equal(listing.status,200)
  const experiments = await listing.json()
  assert.equal(experiments.data.length,0)
  assert.equal(experiments.meta.dataset_count,0)
  report.probes.experiments = 0
  if (withExperiments) {
    directReport = structuredClone(report)
    report.requests = {}
    report.checks = report.checks.slice(0,1)
    stage = 'Create isolated Langfuse fixtures'
    const seed = tools(['exec','-T','-e','LANGFUSE_TRACING_ENABLED=true','-e','CAP_TEMPORARY=yes','agent','python','-'],
      await readFile(resolve(here,'seed.py'),'utf8'))
    console.log(seed.stdout?.match(/Completed variant [AB]|SDK [\d.]+/g))
    if (seed.status !== 0) console.log(seed.stderr?.match(/(?:\w+Error|\w+Exception|line \d+|[45]\d\d )/g)?.slice(-10))
    assert.equal(seed.status,0)
    report.probes.sdk = seed.stdout.match(/SDK ([\d.]+)/)?.[1]
    stage = 'Check synthetic run details'
    const { verifyDetails } = await import('./compare.mjs')
    await verifyDetails({experimentUrl,headers,report,check})
    await run('Synthetic A and B',full,['experiments'],200)
  }
} catch (error) {
  // Do not print Playwright's call log, headers, input values or server payloads.
  report.failedStage = stage
  console.error('Check failed:', stage, error.name, String(error.stack).match(/(?:run|compare|streams)\.mjs:\d+:\d+/g))
  if (withExperiments) {
    const states = tools(['ps','-a','--format','{{.Service}}: {{.State}} {{.Health}} {{.ExitCode}}'])
    console.error(states.stdout)
  }
  process.exitCode = 1
} finally {
  await browser?.close().catch(() => { process.exitCode=1 })
  if (next && next.exitCode === null) next.kill()
  const cleaned = tools(['down','--timeout','4']).status === 0
  report.cleaned = cleaned
  if (!cleaned) { console.error('Check temporary project',project); process.exitCode=1 }
  if (directReport) {
    directReport.cleaned = cleaned
    await writeFile(resolve(out,'factory-direct.json'),JSON.stringify(directReport,null,2)+'\n')
  }
  const file = withStreams ? 'factory-streams.json' : directReport ? 'factory-ab.json' : 'factory-direct.json'
  await writeFile(resolve(out,file),JSON.stringify(report,null,2)+'\n')
}
