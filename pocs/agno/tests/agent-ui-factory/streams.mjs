import assert from 'node:assert/strict'

const reply = 'Deterministic offline reply.'
const kinds = {
  agent: ['sdlc-ticket-agent', 'Run'],
  team: ['governance-team', 'TeamRun'],
  workflow: ['continuous-improvement', 'Workflow']
}
const sessions = new Set()
const runs = new Set()
const pathFor = kind => '/' + kind + 's/' + kinds[kind][0] + '/runs'

function modelCalls(tools) {
  const result = tools(['exec','-T','agent','python','-c',
    "import urllib.request;print(urllib.request.urlopen('http://reply:8080/health',timeout=5).read().decode())"])
  assert.equal(result.status,0)
  const {stream,sync} = JSON.parse(result.stdout)
  assert(Number.isInteger(stream) && Number.isInteger(sync))
  return {stream,sync}
}

export function verifyFixture(tools,report) {
  // Read the active release with the exact loader used by app.py. Reject an
  // unexpected executor, nested condition, model endpoint or non-empty DB.
  const result = tools(['exec','-T','agent','python','-c',
    `from integration.registry import load
import os
from sqlalchemy import create_engine,text
assert os.environ["OPENAI_BASE_URL"]=="http://reply:8080/v1"
assert os.environ["MODEL_ID"]=="fixed-reply"
flow=load()["workflows"]["continuous-improvement"]
assert [(s["type"],s["ref"]) for s in flow["steps"]]==[
    ("team","observability-team"),("executor","require_observability"),
    ("team","governance-team"),("executor","require_governance"),
    ("agent","factory-26"),("agent","factory-19")]
with create_engine(os.environ["DATABASE_URL"]).connect() as db:
    for schema in db.execute(text("SELECT table_schema FROM information_schema.tables WHERE table_name='agno_sessions'")).scalars():
        assert schema.isidentifier()
        assert db.execute(text('SELECT count(*) FROM "' + schema + '".agno_sessions')).scalar()==0`])
  assert.equal(result.status,0)
  assert.deepEqual(modelCalls(tools),{stream:0,sync:0})
  report.probes.emptySessionStore = true
  report.probes.workflowStepsVerified = true
  report.runs = {}
}

async function stream(page,target,kind,send) {
  const [component,prefix] = kinds[kind]
  const [response] = await Promise.all([
    page.waitForResponse(r => r.request().method()==='POST' && r.url()===target+pathFor(kind)), send()
  ])
  assert.equal(response.status(),200)
  assert.match(response.headers()['content-type'],/^text\/event-stream/)
  const frames = (await response.text()).split('\n').filter(line => line.startsWith('data:'))
    .map(line => JSON.parse(line.slice(5)))
  const start = prefix+'Started'
  const end = prefix+'Completed'
  const first = frames.find(frame => frame.event===start)
  const id = first?.run_id
  const session = first?.session_id
  assert(id && session)
  assert(!runs.has(id) && !sessions.has(session))
  runs.add(id)
  sessions.add(session)
  assert(!frames.some(frame => /Error|Failed|Cancelled|ToolCall/.test(frame.event)))
  const root = frames.filter(frame => frame.run_id===id)
  const lifecycle = root.filter(frame => [start,end].includes(frame.event))
  assert.deepEqual(lifecycle.map(frame => frame.event),[start,end])
  assert(lifecycle.every(frame => frame.session_id===session))
  assert(lifecycle.every(frame => !frame[kind+'_id'] || frame[kind+'_id']===component))
  assert(JSON.stringify(lifecycle[1]).includes(reply))
  return { id, session, component, events:[start,end] }
}

export async function runMatrix({page,target,name,posts,report,check,nav,click,all,step}) {
  const rows = report.runs[name] = []
  const finished = []
  page.on('requestfinished',req => {
    if (req.method()==='GET' && req.url().startsWith(target+'/sessions/')) finished.push(req)
  })
  const read = async (kind,path) => {
    const matches = req => req.url().split('?')[0]===target+path && new URL(req.url()).searchParams.get('type')===kind
    const req = finished.find(matches) ?? await page.waitForEvent('requestfinished',matches)
    const response = await req.response()
    assert.equal(response.status(),200)
    return response.json()
  }
  for (const kind of ['workflow','agent','team']) {
    const [component] = kinds[kind]
    const label = name+' '+kind+' sample'
    step(kind+' selection')
    let saved
    if (kind === 'workflow') {
      await nav('Workflows')
      await page.locator('select').filter({has:page.locator('option[value="continuous-improvement"]')}).first().selectOption(component)
      await page.waitForURL(url => url.searchParams.get('factory_id')===component)
      await click('Run workflow')
      if (all) assert.equal(await page.locator('#workflow-run-work-item').inputValue(),'')
      await page.locator('#workflow-run-message').fill(label)
      step(kind+' stream')
      saved = await stream(page,target,kind,() => click('Run once'))
    } else {
      await nav('Agents')
      await click(kind === 'agent' ? 'Agents' : 'Teams')
      await page.locator('aside').getByText(component,{exact:true}).click()
      await page.waitForURL(url => url.searchParams.get('factory_id')===component)
      await page.getByText('Open Chat',{exact:true}).first().click()
      const input = page.getByPlaceholder(/Write a message/)
      await input.fill(label)
      step(kind+' stream')
      saved = await stream(page,target,kind,() => input.press('Enter'))
    }
    const {id,session,events} = saved
    const historyPath = '/sessions/'+session+'/runs'
    const detailPath = historyPath+'/'+id
    const row = {kind,events,fixedReply:true}
    rows.push(row)
    step(kind+' reopen')
    if (kind === 'workflow') {
      await read(kind,detailPath)
      await page.keyboard.press('Escape')
    } else {
      const replyText = page.getByText(reply,{exact:true}).first()
      await page.waitForURL(url => url.searchParams.get('session')===session)
      await replyText.waitFor()
      await click('New Chat')
      await page.waitForURL(url => !url.searchParams.has('session'))
      await replyText.waitFor({state:'hidden'})
      await page.locator('button[title]:has(+ button[aria-label^="Delete session"])').filter({hasText:label}).click()
      await page.waitForURL(url => url.searchParams.get('session')===session)
      await replyText.waitFor()
      row.reopenedChat = true
    }
    step(kind+' history')
    await nav('Runs')
    const filters = page.locator('[aria-label="Run history filters"] select')
    await filters.nth(0).selectOption(kind)
    await filters.nth(1).selectOption(component)
    await page.locator('button[aria-controls="run-history"]').filter({hasText:session}).click()
    await page.locator('button[aria-controls="selected-run-details"]').filter({hasText:id}).click()
    const list = await read(kind,historyPath)
    const detail = await read(kind,detailPath)
    assert((Array.isArray(list) ? list : list.data).some(entry => entry.run_id===id))
    assert.equal(detail.run_id,id)
    assert.equal(detail[kind+'_id'],component)
    if (detail.session_id) assert.equal(detail.session_id,session)
    assert.equal(detail.status,'COMPLETED')
    assert(JSON.stringify(detail).includes(reply))
    Object.assign(row,{historyType:kind,runMatched:true,componentMatched:true,
      sessionMatchedByPath:true,sessionInDetail:!!detail.session_id,storedReply:true,status:detail.status})
    check(name+' '+kind+' SSE and saved history matched')
  }
  assert.deepEqual(posts,['workflow','agent','team'].map(pathFor))
}

export function verifyParity(tools,report,check) {
  assert.equal(runs.size,9)
  assert.equal(sessions.size,9)
  assert.deepEqual(report.runs.Off,report.runs.Partial)
  assert.deepEqual(report.runs.Off,report.runs.Full)
  report.probes.modelCalls = modelCalls(tools)
  assert(report.probes.modelCalls.stream >= 6)
  report.probes.distinctRuns = runs.size
  report.probes.distinctSessions = sessions.size
  check('All three extension settings produced equivalent streams and saved history')
}
