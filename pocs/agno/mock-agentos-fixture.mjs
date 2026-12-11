import { createServer } from 'node:http'

const port = Number(process.env.PORT || 7777)
const attempts = new Map()
const workflowHistoryDb = 'fixture-db-workflows'
const workflowHistoryRevision = 'fixture-history-current'
const desktopDb = 'fixture-db-desktop'
const observeDbs = ['fixture-db-observe-complete', 'fixture-db-observe-missing', 'fixture-db-observe-zero', 'fixture-db-observe-multiple']
const observeEdgeDb = 'fixture-db-observe-edge'
const observeEdgeDates = [
  '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'
]
const observeEdgeZeroDate = '2026-12-07'

const databases = [
  ['fixture-db-slow-a', 'Slow database A'],
  ['fixture-db-fast-b', 'Fast database B'],
  ['fixture-db-403', 'Forbidden database'],
  ['fixture-db-503-once', 'Retry after 503'],
  ['fixture-db-drop-once', 'Retry after disconnect'],
  [workflowHistoryDb, 'Workflow history fixture'],
  [desktopDb, 'Desktop workspace fixture'],
  [observeDbs[0], 'Observe: complete values'],
  [observeDbs[1], 'Observe: missing values'],
  [observeDbs[2], 'Observe: zero values'],
  [observeDbs[3], 'Observe: multiple traces per session'],
  [observeEdgeDb, 'Observe: failure and timing edges'],
  ['fixture-db-observe-slow', 'Observe: slow response'],
  ['fixture-db-observe-fast', 'Observe: fast response']
].map(([db_id, display_name]) => ({
  db_id,
  domain_config: { display_name }
}))

const fixtureAgents = [
  { id: 'fixture-agent-alpha', name: 'Alpha Fixture Agent', db_id: desktopDb },
  { id: 'fixture-agent-beta', name: 'Beta Fixture Agent', db_id: desktopDb }
]
const fixtureTeams = [
  { id: 'fixture-team-gamma', name: 'Gamma Fixture Team', db_id: desktopDb }
]
const workspaceSkill = {
  id: 'fixture-review-evidence',
  name: 'Review evidence',
  description: 'Compare the fixture checks before recording a review.',
  instructions: 'Read the run evidence and record which checks completed.'
}
const workspaceModel = { name: 'FixtureModel', model: 'fixture-model', provider: 'fixture' }

const factoryAgentDefinition = (component) => ({
  ...component,
  group: 'Fixture',
  summary: 'Synthetic detail used to verify Workflow component switching.',
  inputs: 'Fixture input',
  outputs: 'Fixture output',
  skills: component.id === 'fixture-team-gamma' ? [] : [workspaceSkill],
  instructions: 'Never execute; this record exists only for UI verification.',
  revision: 'fixture-revision',
  source: 'fixture'
})
const runtimeComponent = (component) => ({
  ...component,
  role: 'Review saved verification evidence',
  model: workspaceModel,
  tools: component.id === 'fixture-team-gamma' ? [] : [{
    name: 'review_record',
    description: 'Read one verification record.',
    parameters: {
      type: 'object',
      properties: {
        record_id: { type: component.id === 'fixture-agent-alpha' ? 'string' : 'integer' }
      },
      required: ['record_id']
    }
  }]
})

const sendJson = (response, status, body) => {
  if (response.destroyed) return
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(JSON.stringify(body))
}

const firstObserveAttempt = (path) => {
  const key = `${observeEdgeDb}:${path}`
  if (attempts.has(key)) return false
  attempts.set(key, 1)
  return true
}

const recordPage = (url, records, defaultLimit = 20) => {
  const page = Number(url.searchParams.get('page') || 1)
  const limit = Number(url.searchParams.get('limit') || defaultLimit)
  return {
    data: records.slice((page - 1) * limit, page * limit),
    meta: { page, limit, total_pages: Math.ceil(records.length / limit), total_count: records.length }
  }
}

const sessionPayload = (name) => ({
  data: [{
    session_id: `fixture-${name.toLowerCase().replaceAll(' ', '-')}`,
    session_name: name,
    session_type: 'agent',
    component_id: 'fixture-agent',
    updated_at: '2026-11-22T00:00:00Z'
  }],
  meta: { page: 1, limit: 5, total_pages: 1, total_count: 1 }
})

const workflowFixtureSessions = [
  {
    session_id: 'fixture-workflow-agent-session',
    session_name: 'PAY-482 verification (Agent storage)',
    session_type: 'agent',
    component_id: 'fixture-agent-alpha',
    agent_id: 'fixture-agent-alpha',
    workflow_id: 'fixture-workflow',
    created_at: 1796793120,
    updated_at: 1796793420
  },
  {
    session_id: 'fixture-workflow-team-session',
    session_name: 'PAY-482 governance (Team storage)',
    session_type: 'team',
    component_id: 'fixture-team-gamma',
    team_id: 'fixture-team-gamma',
    workflow_id: 'fixture-workflow',
    created_at: 1796793000,
    updated_at: 1796793300
  },
  {
    session_id: 'fixture-workflow-session',
    session_name: 'PAY-482 release check (Workflow storage)',
    session_type: 'workflow',
    component_id: 'fixture-workflow',
    workflow_id: 'fixture-workflow',
    created_at: 1796792880,
    updated_at: 1796793180
  },
  ...Array.from({ length: 5 }, (_, index) => ({
    session_id: `fixture-agent-archive-${index + 1}`,
    session_name: `Agent archive ${index + 1}`,
    session_type: 'agent',
    component_id: 'fixture-agent-alpha',
    agent_id: 'fixture-agent-alpha',
    created_at: 1796792700 - index * 60,
    updated_at: 1796792700 - index * 60
  }))
]

const observeEdgeSession = workflowFixtureSessions.find((session) => session.session_id === 'fixture-workflow-session')

const workflowHistorySession = {
  session_id: 'fixture-workflow-history-session',
  session_name: 'Verification history (Team storage)',
  session_type: 'team',
  component_id: 'fixture-team-gamma',
  team_id: 'fixture-team-gamma',
  workflow_id: 'fixture-secondary-workflow',
  db_id: workflowHistoryDb,
  created_at: 1796792880,
  updated_at: 1796793420
}
const desktopSessions = [fixtureAgents[0], fixtureTeams[0]].map((component, index) => {
  const type = index === 0 ? 'agent' : 'team'
  return {
    session_id: `fixture-desktop-${type}-session`,
    session_name: index === 0 ? 'Review the release checklist' : 'Review evidence with the team',
    session_type: type,
    component_id: component.id,
    [`${type}_id`]: component.id,
    created_at: 1796793000 - index * 60,
    updated_at: 1796793420 - index * 60
  }
})
const unindexedHistorySession = {
  ...workflowHistorySession,
  session_id: 'fixture-workflow-unindexed-session'
}
const historyStep = {
  step_id: 'fixture-primary-audit',
  step_name: 'Audit evidence',
  step_type: 'agent'
}
const workflowHistoryRuns = [
  {
    run_id: 'fixture-history-retries',
    status: 'COMPLETED',
    created_at: 1796793420,
    workflow_revision: workflowHistoryRevision,
    run_input: { work_item: 'FIXTURE-482' },
    content: 'The retry completed. One legacy result has an ambiguous step name.',
    step_results: [
      { ...historyStep, success: false, error: 'First attempt timed out.', created_at: 1796793410 },
      { ...historyStep, success: true, content: 'Second attempt completed.', created_at: 1796793415 },
      { step_name: historyStep.step_name, content: 'Legacy name-only audit result.' },
      { step_name: 'Summarize audit', success: true, content: 'Unique-name match.' }
    ]
  },
  {
    run_id: 'fixture-history-prior-revision',
    status: 'COMPLETED',
    created_at: 1796793300,
    workflow_revision: 'fixture-history-previous',
    step_results: [{ ...historyStep, success: true, content: 'Previous-definition evidence.' }]
  }
].map((run) => ({
  ...run,
  session_id: workflowHistorySession.session_id,
  workflow_id: workflowHistorySession.workflow_id
}))
const findWorkflowHistorySession = (sessionId, dbId) =>
  dbId === workflowHistoryDb
    ? [workflowHistorySession, unindexedHistorySession].find(({ session_id }) => session_id === sessionId)
    : undefined
const findScopedFixtureSession = (sessionId, dbId) => {
  if (!dbId) return findFixtureSession(sessionId)
  if (dbId === desktopDb) return desktopSessions.find((session) => session.session_id === sessionId)
  if (dbId === observeEdgeDb) return observeEdgeSession.session_id === sessionId ? observeEdgeSession : undefined
  return findWorkflowHistorySession(sessionId, dbId)
}

const fixtureChatRuns = new Map()
const fixtureLaunchRuns = new Map()
const fixtureLaunchSessions = new Map()
const launchScenarios = [
  { id: 'pause', recommendation: 'PAUSE', reason: 'Pause at the verification gate and wait for Continue.' },
  { id: 'cancel', recommendation: 'CANCEL', reason: 'Keep the event stream open for Cancel.' },
  { id: 'resume', recommendation: 'RECONNECT', reason: 'End the first stream while running and finish on Reconnect.' }
]

const findFixtureSession = (sessionId) =>
  fixtureLaunchSessions.get(sessionId) ||
  workflowFixtureSessions.find(({ session_id }) => session_id === sessionId)

const fixtureSessionRuns = (session, type) => {
  const session_id = session.session_id
  if (session === workflowHistorySession && type === 'workflow') return workflowHistoryRuns
  if (session === unindexedHistorySession && type === 'workflow') return [{
    ...workflowHistoryRuns[0],
    run_id: 'fixture-history-unindexed',
    session_id
  }]
  if (type === 'workflow' && session.workflow_id) {
    const launched = [...fixtureLaunchRuns.values()].reverse()
      .map(({ run }) => run)
      .filter((run) => run.session_id === session_id)
    const seeded = workflowFixtureSessions.includes(session) ? [
      { run_id: 'fixture-workflow-run-0248', status: 'COMPLETED', created_at: 1796793420, run_input: { work_item: 'PAY-482' } },
      { run_id: 'fixture-workflow-run-0247', status: 'ERROR', created_at: 1796793300 },
      { run_id: 'fixture-workflow-run-0246', status: 'PAUSED', created_at: 1796793180, run_input: { work_item: 'PAY-482' } }
    ].map((run) => ({ ...run, session_id, workflow_id: session.workflow_id })) : []
    return [...launched, ...seeded]
  }
  if (type === session.session_type && (type === 'agent' || type === 'team')) {
    const launched = [...fixtureChatRuns.values()]
      .map(({ run }) => run)
      .filter((run) => run.session_id === session_id)
    if (session_id.startsWith('fixture-desktop-chat-session-')) return launched
    const run = {
      run_id: `${session_id}-run`,
      session_id,
      [`${type}_id`]: session.component_id,
      status: 'COMPLETED',
      created_at: session.created_at + 30
    }
    if (!desktopSessions.includes(session)) return [run]
    const output = type === 'team'
      ? 'The team reviewed the evidence and found two checks ready for sign-off.'
      : 'The checklist includes a passing retry test and a reviewed release note.'
    return [{
      ...run,
      run_input: { input_content: 'Summarize the saved release verification.', input_content_type: 'str' },
      content: output,
      messages: [
        { role: 'user', content: 'Summarize the saved release verification.', created_at: run.created_at },
        { role: 'assistant', content: output, created_at: run.created_at }
      ],
      input_media: { files: [{ filename: 'verification.txt', mime_type: 'text/plain', content: 'Rml4dHVyZSBldmlkZW5jZS4=' }] },
      tools: [{
        tool_call_id: 'fixture-review-tool-call',
        tool_name: type === 'team' ? 'delegate_task_to_member' : 'review_record',
        tool_args: { record_id: 'FIXTURE-482' },
        result: 'Two synthetic verification checks.'
      }],
      metrics: { total_tokens: 80 },
      events: [{ event: type === 'team' ? 'TeamRunCompleted' : 'RunCompleted' }]
    }, ...launched]
  }
  return []
}

const writeFixtureEvent = (response, event) => {
  if (!response.destroyed && !response.writableEnded) {
    response.write(`event: ${event.event}\ndata: ${JSON.stringify(event)}\n\n`)
  }
}

const beginFixtureStream = (response) => {
  response.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    'x-accel-buffering': 'no'
  })
  response.flushHeaders()
}

const appendFixtureEvent = (record, event, status) => {
  record.run.status = status
  const payload = {
    event,
    status,
    event_index: record.run.events.length,
    workflow_id: record.run.workflow_id,
    session_id: record.run.session_id,
    run_id: record.run.run_id
  }
  record.run.events.push(payload)
  if (record.response) writeFixtureEvent(record.response, payload)
}

const finishFixtureRun = (record, cancelled = false) => {
  clearTimeout(record.timer)
  delete record.run.pause_kind
  delete record.run.paused_step_name
  if (!cancelled) {
    record.run.content = 'Synthetic verification completed.'
    record.run.step_results = [{ step_id: 'fallback-review', step_name: 'Fallback Review', success: true }]
  }
  appendFixtureEvent(record, cancelled ? 'WorkflowCancelled' : 'WorkflowCompleted', cancelled ? 'CANCELLED' : 'COMPLETED')
  record.response?.end()
  record.response = undefined
}

const handleFixtureLaunch = async (request, response, url, workflowId, runId, operation) => {
  if (workflowId !== 'fixture-workflow') {
    return sendJson(response, 404, { detail: 'Fixture Workflow not found.' })
  }
  let body = ''
  for await (const chunk of request) body += chunk
  const form = new URLSearchParams(body)
  const stream = form.get('stream') !== 'false'
  const requestedSession = form.get('session_id') || url.searchParams.get('session_id')

  if (!operation) {
    const scenario = request.headers['x-agno-scenario-id'] || 'pause'
    const workItem = request.headers['x-agno-work-id']
    if (!form.get('message')?.trim() || !launchScenarios.some(({ id }) => id === scenario) ||
        (workItem && workItem !== 'FIXTURE-482')) {
      return sendJson(response, 422, { detail: 'Enter a message and select a valid fixture scenario.' })
    }
    const ordinal = fixtureLaunchRuns.size + 1
    const session_id = requestedSession || `fixture-launch-session-${ordinal}`
    const created_at = 1796796600 + ordinal
    const existingSession = findFixtureSession(session_id)
    if (existingSession && existingSession.workflow_id !== workflowId) {
      return sendJson(response, 404, { detail: 'Fixture session does not belong to this Workflow.' })
    }
    if (!existingSession) {
      fixtureLaunchSessions.set(session_id, {
        session_id, session_name: `Launcher fixture ${ordinal}`, session_type: 'workflow',
        workflow_id: workflowId, component_id: workflowId, created_at, updated_at: created_at
      })
    }
    const record = {
      run: {
        run_id: `fixture-launch-run-${ordinal}`, session_id, workflow_id: workflowId, created_at,
        run_input: workItem ? { work_item: workItem } : undefined, events: []
      }
    }
    fixtureLaunchRuns.set(record.run.run_id, record)
    if (stream) {
      beginFixtureStream(response)
      record.response = response
    }
    appendFixtureEvent(record, 'WorkflowStarted', 'RUNNING')
    if (scenario === 'pause') {
      record.run.pause_kind = 'confirmation'
      record.run.paused_step_name = 'Fallback Review'
      record.run.step_results = [{ step_id: 'fallback-review', step_name: 'Fallback Review', is_paused: true }]
      appendFixtureEvent(record, 'WorkflowPaused', 'PAUSED')
    }
    if (scenario === 'cancel') {
      record.timer = setTimeout(() => finishFixtureRun(record), 30000)
      record.timer.unref()
      if (stream) {
        response.once('close', () => { record.response = undefined })
        return
      }
    }
    record.response = undefined
    return stream ? response.end() : sendJson(response, 200, record.run)
  }

  const record = fixtureLaunchRuns.get(runId)
  if (!record || (requestedSession && requestedSession !== record.run.session_id)) {
    return sendJson(response, 404, { detail: 'Fixture run not found in this session.' })
  }
  if (operation === 'cancel') {
    if (record.run.status !== 'RUNNING') return sendJson(response, 409, { detail: 'The fixture run is not running.' })
    finishFixtureRun(record, true)
    return sendJson(response, 200, record.run)
  }
  if (operation === 'continue') {
    if (record.run.status !== 'PAUSED') return sendJson(response, 409, { detail: 'The fixture run is not paused.' })
    if (stream) {
      beginFixtureStream(response)
      record.response = response
    }
    finishFixtureRun(record)
    if (!stream) return sendJson(response, 200, record.run)
    return
  }
  if (record.run.status === 'RUNNING') finishFixtureRun(record)
  const cursor = Number(form.get('last_event_index') ?? -1)
  beginFixtureStream(response)
  record.run.events.filter(({ event_index }) => event_index > cursor)
    .forEach((event) => writeFixtureEvent(response, event))
  return response.end()
}

const chatFixtureForm = async (request) => {
  const chunks = []
  let bytes = 0
  for await (const chunk of request) {
    bytes += chunk.length
    if (bytes > 128 * 1024) throw new Error('Fixture request is too large.')
    chunks.push(chunk)
  }
  return new Request('http://fixture.local', {
    method: 'POST',
    headers: { 'content-type': request.headers['content-type'] || 'application/x-www-form-urlencoded' },
    body: Buffer.concat(chunks)
  }).formData()
}

const chatFixtureEvent = (record, name, data = {}) => {
  const event = {
    event: record.type === 'agent' ? name : 'Team' + name,
    run_id: record.run.run_id,
    session_id: record.run.session_id,
    [record.type + '_id']: record.componentId,
    event_index: record.run.events.length,
    created_at: record.run.created_at,
    ...data
  }
  record.run.events.push(event)
  if (record.response) writeFixtureEvent(record.response, event)
}

const finishChatFixtureRun = (record, cancelled = false) => {
  clearTimeout(record.timer)
  record.run.status = cancelled ? 'CANCELLED' : 'COMPLETED'
  if (!cancelled) {
    const delta = 'Synthetic reply completed.'
    record.run.content += delta
    chatFixtureEvent(record, 'RunContent', { content: delta })
  }
  chatFixtureEvent(record, cancelled ? 'RunCancelled' : 'RunCompleted', { content: record.run.content })
  record.response?.end()
  record.response = undefined
}

const handleChatFixtureRun = async (request, response, url, { type, componentId, runId, operation }) => {
  const roster = type === 'agent' ? fixtureAgents : fixtureTeams
  if (!roster.some(({ id }) => id === componentId)) {
    return sendJson(response, 404, { detail: 'Fixture chat component not found.' })
  }

  const form = operation === 'cancel' ? new FormData() : await chatFixtureForm(request)
  const requestedSession = form.get('session_id') || url.searchParams.get('session_id')
  if (!operation) {
    const input = form.get('message')
    if (typeof input !== 'string' || !input.trim()) {
      return sendJson(response, 422, { detail: 'Enter a message to start this synthetic chat run.' })
    }
    const existing = requestedSession && desktopSessions.find((session) => session.session_id === requestedSession)
    if (requestedSession && (!existing || existing.component_id !== componentId || existing.session_type !== type)) {
      return sendJson(response, 404, { detail: 'Chat fixture session does not belong to this component.' })
    }

    const ordinal = fixtureChatRuns.size + 1
    const session_id = existing?.session_id || 'fixture-desktop-chat-session-' + ordinal
    const created_at = Math.floor(Date.now() / 1000)
    const files = await Promise.all(form.getAll('files').filter((file) => typeof file !== 'string').map(async (file) => ({
      filename: file.name,
      mime_type: file.type || 'application/octet-stream',
      size: file.size,
      content: file.type.startsWith('text/') ? await file.text() : Buffer.from(await file.arrayBuffer()).toString('base64')
    })))
    if (existing) {
      existing.updated_at = created_at
    } else {
      desktopSessions.unshift({
        session_id, session_name: input.split('\n', 1)[0], session_type: type,
        [type + '_id']: componentId, component_id: componentId, created_at, updated_at: created_at
      })
    }

    const record = {
      type, componentId, response,
      run: {
        run_id: 'fixture-desktop-chat-run-' + ordinal, session_id, [type + '_id']: componentId,
        created_at, status: 'RUNNING', run_input: input, input_media: { files },
        content: 'Synthetic reply started. ', events: []
      }
    }
    fixtureChatRuns.set(record.run.run_id, record)
    beginFixtureStream(response)
    chatFixtureEvent(record, 'RunStarted')
    chatFixtureEvent(record, 'RunContent', { content: record.run.content })

    if (input.toLowerCase().startsWith('fixture pause')) {
      record.run.status = 'PAUSED'
      chatFixtureEvent(record, 'RunPaused')
      record.response = undefined
      return response.end()
    }
    if (input.toLowerCase().startsWith('fixture stop')) {
      record.timer = setTimeout(() => finishChatFixtureRun(record), 45000)
      record.timer.unref()
      response.once('close', () => { if (record.response === response) record.response = undefined })
      return
    }
    if (input.toLowerCase().startsWith('fixture reconnect') && form.get('background') === 'true') {
      setTimeout(() => {
        if (record.response === response) record.response = undefined
        response.socket?.destroy()
      }, 750).unref()
      return
    }
    return finishChatFixtureRun(record)
  }

  const record = fixtureChatRuns.get(runId)
  if (!record || record.type !== type || record.componentId !== componentId ||
      (requestedSession && requestedSession !== record.run.session_id)) {
    return sendJson(response, 404, { detail: 'Synthetic chat run not found in this component and session.' })
  }
  if (operation === 'cancel') {
    if (record.run.status !== 'RUNNING') return sendJson(response, 409, { detail: 'The chat run is not running.' })
    finishChatFixtureRun(record, true)
    return sendJson(response, 200, record.run)
  }
  if (operation === 'continue' && record.run.status === 'PAUSED') {
    record.response = response
    beginFixtureStream(response)
    return finishChatFixtureRun(record)
  }
  if (operation === 'resume' && record.run.status === 'RUNNING') {
    const cursor = Number(form.get('last_event_index'))
    if (!form.has('last_event_index') || !Number.isInteger(cursor) || cursor < 0 || cursor >= record.run.events.length) {
      return sendJson(response, 422, { detail: 'The synthetic stream cursor is invalid.' })
    }
    record.response = response
    beginFixtureStream(response)
    record.run.events.slice(cursor + 1).forEach((event) => writeFixtureEvent(response, event))
    return finishChatFixtureRun(record)
  }
  return sendJson(response, 409, { detail: 'The synthetic run is in the wrong lifecycle state.' })
}

const server = createServer((request, response) => {
  const url = new URL(request.url || '/', `http://127.0.0.1:${port}`)
  const pathname = url.pathname.replace(/\/$/, '') || '/'
  const requestedDbId = url.searchParams.get('db_id')
  if (requestedDbId === 'fixture-db-observe-slow' || requestedDbId === 'fixture-db-observe-fast') {
    const slow = requestedDbId.endsWith('-slow')
    const label = slow ? 'Slow A' : 'Fast B'
    const value = slow ? 111 : 222
    const delay = slow ? 1800 : 40
    const sendRace = (body, status = 200) => setTimeout(() => sendJson(response, status, body), delay)
    const raceTrace = {
      trace_id: 'fixture-trace-race', name: `Race trace ${label}`, status: 'OK', duration: '2s',
      total_spans: 1, error_count: 0, run_id: 'fixture-race-run', session_id: 'fixture-race-session',
      start_time: '2026-12-09T05:16:00.000Z', end_time: '2026-12-09T05:16:02.000Z',
      created_at: '2026-12-09T05:16:00.000Z'
    }
    if (pathname === '/traces') {
      const matches = ['trace_id', 'run_id', 'session_id', 'status'].every(
        key => !url.searchParams.has(key) || url.searchParams.get(key) === raceTrace[key]
      )
      return sendRace(recordPage(url, matches ? [raceTrace] : [], 10))
    }
    if (pathname === '/traces/fixture-trace-race') return sendRace({
      ...raceTrace, input: { source: label, value }, output: { source: label, value },
      tree: [{ id: 'fixture-race-span', name: `Race span ${label}`, type: 'workflow', status: 'OK',
        duration: '2s', start_time: raceTrace.start_time, end_time: raceTrace.end_time,
        output: { source: label, value } }]
    })
    if (pathname === '/trace_session_stats') return sendRace(recordPage(url, [{
      session_id: raceTrace.session_id, total_traces: 1, first_trace_at: raceTrace.start_time,
      last_trace_at: raceTrace.start_time
    }], 10))
    if (pathname === '/metrics') {
      const start = url.searchParams.get('starting_date') || '2026-12-08'
      const end = url.searchParams.get('ending_date') || '2026-12-09'
      const rows = [...new Set([start, end])].map(date => ({
        date, agent_runs_count: value, agent_sessions_count: value, team_runs_count: 0,
        team_sessions_count: 0, workflow_runs_count: 0, workflow_sessions_count: 0, users_count: 0,
        token_metrics: { input_tokens: value, output_tokens: 0, total_tokens: value }, model_metrics: [],
        created_at: `${date}T00:00:00Z`, updated_at: `${date}T23:59:59Z`
      }))
      return sendRace({ metrics: rows, updated_at: '2026-12-09T00:00:00Z' })
    }
    if (pathname.startsWith('/os/metrics/')) {
      const metric = pathname.split('/').at(-1)
      const common = { window_days: 1, updated_at: '2026-12-09T00:00:00Z' }
      if (metric === 'runs') return sendRace({ ...common, total_runs: value, success_rate: 100, previous_total_runs: value, change_percent: 0, metrics: [] })
      if (metric === 'sessions') return sendRace({ ...common, total_sessions: value, previous_total_sessions: value, change_percent: 0, metrics: [] })
      if (metric === 'tokens') return sendRace({ ...common, total_tokens: value, previous_total_tokens: value, change_percent: 0, metrics: [] })
      if (metric === 'models') return sendRace({ ...common, total_model_runs: value, models: [{ model_id: `race-${label}`, model_provider: 'fixture', runs_count: value, runs_share: 100 }] })
      if (metric === 'latency') return sendRace({ ...common, runs_count: value, avg_duration_ms: value, median_duration_ms: value, p95_duration_ms: value, max_duration_ms: value, metrics: [] })
    }
  }
  const chatMatch = pathname.match(/^\/(agents|teams)\/([^/]+)\/runs(?:\/([^/]+)\/(cancel|continue|resume))?$/)
  if (request.method === 'POST' && chatMatch) {
    const [, family, componentId, runId, operation] = chatMatch
    void handleChatFixtureRun(request, response, url, {
      type: family === 'agents' ? 'agent' : 'team',
      componentId: decodeURIComponent(componentId),
      runId,
      operation
    }).catch(() => {
      if (response.headersSent) response.end()
      else sendJson(response, 400, { detail: 'Could not read the synthetic Chat request.' })
    })
    return
  }
  const launchMatch = pathname.match(/^\/workflows\/([^/]+)\/runs(?:\/([^/]+)\/(cancel|continue|resume))?$/)
  if (request.method === 'POST' && launchMatch) {
    const [, workflowId, runId, operation] = launchMatch
    void handleFixtureLaunch(request, response, url, decodeURIComponent(workflowId), runId, operation)
      .catch(() => sendJson(response, 400, { detail: 'Could not read the fixture request.' }))
    return
  }
  if (pathname === '/factory/work-items') {
    return sendJson(response, 200, {
      scope: 'Synthetic Launcher fixture',
      work_items: [{
        id: 'FIXTURE-482',
        title: 'Exercise Workflow controls',
        problem: 'Verify the Launcher receipt and the selected saved Run.',
        acceptance_criteria: ['The fixture returns the exact session and run IDs.'],
        scenarios: launchScenarios
      }]
    })
  }

  if (pathname === '/health') {
    return sendJson(response, 200, { status: 'ok' })
  }
  if (pathname === '/info') {
    return sendJson(response, 200, {
      agno_version: '3.2.1',
      os_id: 'agent-ui-fixture',
      agentos_version: 'fixture',
      agentos_id: 'agent-ui-fixture',
      auth_enabled: false,
      interfaces: []
    })
  }
  if (pathname === '/config') {
    return sendJson(response, 200, {
      agents: fixtureAgents,
      teams: fixtureTeams,
      workflows: [
        { id: 'fixture-workflow', name: 'Fixture Workflow' },
        { id: 'fixture-secondary-workflow', name: 'Secondary Fixture Workflow' }
      ],
      session: { dbs: databases },
      interfaces: [],
      available_models: [workspaceModel]
    })
  }
  if (pathname === '/factory/revision') {
    return sendJson(response, 200, { revision: 'fixture-revision' })
  }
  if (pathname === '/factory/catalog') {
    return sendJson(response, 200, {
      revision: 'fixture-revision',
      scope: 'Synthetic Factory catalog',
      skills: [{
        ...workspaceSkill,
        agents: fixtureAgents.map(({ id, name }) => ({ id, name, group: 'Fixture' }))
      }]
    })
  }
  if (pathname === '/agents') {
    return sendJson(response, 200, fixtureAgents.map((component) => ({ ...component, model: workspaceModel })))
  }
  if (pathname === '/teams') {
    return sendJson(response, 200, fixtureTeams.map((component) => ({ ...component, model: workspaceModel })))
  }
  const agentMatch = pathname.match(/^\/agents\/([^/]+)$/)
  if (agentMatch) {
    const component = fixtureAgents.find(({ id }) => id === agentMatch[1])
    return component
      ? sendJson(response, 200, runtimeComponent(component))
      : sendJson(response, 404, { detail: 'Fixture agent not found.' })
  }
  const teamMatch = pathname.match(/^\/teams\/([^/]+)$/)
  if (teamMatch) {
    const component = fixtureTeams.find(({ id }) => id === teamMatch[1])
    return component
      ? sendJson(response, 200, { ...runtimeComponent(component), mode: 'coordinate', members: fixtureAgents })
      : sendJson(response, 404, { detail: 'Fixture Team not found.' })
  }
  const factoryAgentMatch = pathname.match(/^\/factory\/agents\/([^/]+)$/)
  if (factoryAgentMatch) {
    const component = fixtureAgents.find(({ id }) => id === factoryAgentMatch[1])
    return component
      ? sendJson(response, 200, factoryAgentDefinition(component))
      : sendJson(response, 404, { detail: 'Fixture Agent definition not found.' })
  }
  const factoryTeamMatch = pathname.match(/^\/factory\/teams\/([^/]+)$/)
  if (factoryTeamMatch) {
    const component = fixtureTeams.find(({ id }) => id === factoryTeamMatch[1])
    return component
      ? sendJson(response, 200, {
          ...factoryAgentDefinition(component),
          members: [{ id: fixtureAgents[0].id, name: fixtureAgents[0].name, role: 'Review verification evidence' }],
          workflows: [{ id: 'fixture-workflow', name: 'Fixture Workflow' }],
          instructions: 'Synthetic Team detail only; never delegate or execute.'
        })
      : sendJson(response, 404, { detail: 'Fixture Team definition not found.' })
  }
  if (pathname === '/workflows') {
    return sendJson(response, 200, [
      {
        id: 'fixture-workflow',
        name: 'Fixture Workflow',
        description: 'Synthetic labels only; this workflow is never executed.'
      },
      {
        id: 'fixture-secondary-workflow',
        name: 'Secondary Fixture Workflow',
        description: 'Synthetic deep-link target; this workflow is never executed.'
      }
    ])
  }
  if (pathname === '/workflows/fixture-workflow') {
    return sendJson(response, 200, {
      id: 'fixture-workflow',
      name: 'Fixture Workflow',
      steps: [{ name: 'Fallback runtime step', type: 'custom' }]
    })
  }
  if (pathname === '/factory/workflows/fixture-workflow') {
    return sendJson(response, 200, {
      id: 'fixture-workflow',
      name: 'Fixture Workflow',
      revision: 'fixture-revision',
      steps: [
        {
          id: 'candidate-tests-pass',
          name: 'Candidate Tests Pass',
          type: 'condition',
          steps: [{
            id: 'parallel-verification',
            name: 'Parallel Verification',
            type: 'parallel',
            steps: [
              { id: 'test-agent', name: 'Test Agent', type: 'agent', ref: 'fixture-agent-alpha' },
              { id: 'security-agent', name: 'Security Agent', type: 'agent', ref: 'fixture-agent-beta' },
              { id: 'governance-team', name: 'Governance Team', type: 'team', ref: 'fixture-team-gamma' }
            ]
          }],
          else_steps: [{ id: 'fallback-review', name: 'Fallback Review', type: 'agent', ref: 'fixture-agent-beta' }]
        },
        { id: 'publish-verification-report', name: 'Publish Verification Report', type: 'agent', ref: 'fixture-agent-alpha' }
      ]
    })
  }
  if (pathname === '/workflows/fixture-secondary-workflow') {
    return sendJson(response, 200, {
      id: 'fixture-secondary-workflow',
      name: 'Secondary Fixture Workflow',
      steps: [{ id: 'secondary-runtime-step', name: 'Secondary runtime step', type: 'custom' }]
    })
  }
  if (pathname === '/factory/workflows/fixture-secondary-workflow') {
    return sendJson(response, 200, {
      id: 'fixture-secondary-workflow',
      name: 'Secondary Fixture Workflow',
      revision: workflowHistoryRevision,
      steps: [
        { id: 'fixture-primary-audit', name: 'Audit evidence', type: 'agent', ref: 'fixture-agent-alpha' },
        { id: 'fixture-secondary-audit', name: 'Audit evidence', type: 'agent', ref: 'fixture-agent-beta' },
        { id: 'secondary-proof-step', name: 'Summarize audit', type: 'agent', ref: 'fixture-agent-beta' }
      ]
    })
  }
  if (pathname === '/sessions') {
    const dbId = url.searchParams.get('db_id') || 'default'
    const attempt = (attempts.get(dbId) || 0) + 1
    attempts.set(dbId, attempt)

    if (dbId === 'fixture-db-403') {
      return sendJson(response, 403, { detail: 'Fixture token is not permitted.' })
    }
    if (dbId === 'fixture-db-503-once' && attempt === 1) {
      return sendJson(response, 503, { detail: 'One-time fixture failure.' })
    }
    if (dbId === 'fixture-db-drop-once' && attempt === 1) {
      response.destroy()
      return
    }

    if (dbId === 'fixture-db-slow-a') {
      return setTimeout(() => sendJson(response, 200, sessionPayload('Slow A result')), 1800)
    }
    if (dbId === 'fixture-db-fast-b') {
      return setTimeout(() => sendJson(response, 200, sessionPayload('Fast B result')), 80)
    }
    if (dbId === 'fixture-db-503-once' || dbId === 'fixture-db-drop-once') {
      return sendJson(response, 200, { data: [], meta: { page: 1, limit: 5, total_pages: 0, total_count: 0 } })
    }
    const type = url.searchParams.get('type')
    const componentId = url.searchParams.get('component_id')
    const availableSessions = dbId === workflowHistoryDb ? [workflowHistorySession] :
      dbId === observeEdgeDb ? [observeEdgeSession] :
      dbId === desktopDb ? desktopSessions : [...fixtureLaunchSessions.values(), ...workflowFixtureSessions]
    const matchingSessions = availableSessions.filter((session) =>
      (!type || session.session_type === type) && (!componentId || session.component_id === componentId)
    ).sort((left, right) => url.searchParams.get('sort_by') === 'updated_at'
      ? right.updated_at - left.updated_at
      : right.created_at - left.created_at)
    return sendJson(response, 200, recordPage(url, matchingSessions, 5))
  }
  const sessionRunsMatch = pathname.match(/^\/sessions\/([^/]+)\/(runs|run-previews)$/)
  if (sessionRunsMatch) {
    const sessionId = decodeURIComponent(sessionRunsMatch[1])
    const dbId = url.searchParams.get('db_id')
    const session = findScopedFixtureSession(sessionId, dbId)
    if (!session) {
      return sendJson(response, 404, { detail: 'Fixture session not found.' })
    }
    const status = url.searchParams.get('status')
    const after = url.searchParams.get('created_after')
    const before = url.searchParams.get('created_before')
    const runs = fixtureSessionRuns(session, url.searchParams.get('type')).filter((run) =>
      (!status || run.status === status) &&
      (!after || run.created_at >= Number(after)) &&
      (!before || run.created_at <= Number(before))
    )
    const previewsOnly = sessionRunsMatch[2] === 'run-previews'
    return sendJson(response, 200, previewsOnly
      ? runs.map(({ run_id, session_id, status, created_at, workflow_id, agent_id, team_id }) =>
          ({ run_id, session_id, status, created_at, workflow_id, agent_id, team_id }))
      : runs)
  }
  const sessionRunMatch = pathname.match(/^\/sessions\/([^/]+)\/runs\/([^/]+)$/)
  if (sessionRunMatch) {
    const sessionId = decodeURIComponent(sessionRunMatch[1])
    const runId = decodeURIComponent(sessionRunMatch[2])
    const dbId = url.searchParams.get('db_id')
    const session = findScopedFixtureSession(sessionId, dbId)
    const type = url.searchParams.get('type')
    const run = session && fixtureSessionRuns(session, type).find(({ run_id }) => run_id === runId)
    if (!run) {
      return sendJson(response, 404, { detail: 'Fixture run not found.' })
    }
    if (session.db_id === workflowHistoryDb || desktopSessions.includes(session) || fixtureLaunchRuns.get(runId)?.run === run) {
      return sendJson(response, 200, run)
    }
    if (type !== 'workflow') {
      return sendJson(response, 200, {
        ...run,
        run_input: { question: 'Summarize fixture status' },
        content: 'Fixture status is ready.',
        messages: [{ role: 'assistant', content: 'Fixture status is ready.' }],
        tools: [{ tool_name: 'fixture_status' }],
        events: [{ event: 'RunCompleted' }],
        metrics: { total_tokens: 25 }
      })
    }
    if (run.status === 'PAUSED') {
      return sendJson(response, 200, {
        ...run,
        pause_kind: 'confirmation',
        paused_step_name: 'Fallback Review',
        step_results: [{ step_id: 'fallback-review', step_name: 'Fallback Review', is_paused: true }],
        events: [{ event: 'WorkflowPaused' }]
      })
    }
    if (runId === 'fixture-workflow-run-0247') {
      return sendJson(response, 200, {
        run_id: runId,
        session_id: sessionId,
        workflow_id: 'fixture-workflow',
        status: 'ERROR',
        created_at: 1796793300,
        error: { message: 'Synthetic verification timeout.', source: 'fixture' },
        step_results: [{
          step_name: 'Retired verification gate',
          step_type: 'agent',
          success: false,
          error: 'No matching step exists in the current definition.',
          created_at: '2026-12-09T13:15:00+08:00',
          metrics: { duration_ms: 5000 },
          content: { received: 'retired branch evidence' }
        }],
        events: [{ event: 'workflow.failed', created_at: '2026-12-09T13:15:05+08:00' }],
        metrics: { input_tokens: 122, output_tokens: 0, total_tokens: 122 }
      })
    }
    return setTimeout(() => sendJson(response, 200, {
      run_id: runId,
      session_id: sessionId,
      workflow_id: 'fixture-workflow',
      status: 'COMPLETED',
      created_at: 1796793420,
      run_input: { work_item: 'PAY-482', candidate: 'release/2026.12' },
      content: { report: 'Parallel verification passed; report ready.' },
      step_results: [{
        step_id: 'candidate-tests-pass',
        step_name: 'Candidate Tests Pass',
        step_type: 'condition',
        success: true,
        created_at: '2026-12-09T13:16:00+08:00',
        metrics: { duration_ms: 4200 },
        steps: [{
          step_id: 'parallel-verification',
          step_name: 'Parallel Verification',
          step_type: 'parallel',
          success: true,
          created_at: '2026-12-09T13:16:02+08:00',
          metrics: { duration_ms: 3100 },
          steps: [
            { step_id: 'security-agent', step_name: 'Security Agent', step_type: 'agent', executor_name: 'Beta Fixture Agent', success: true, created_at: '2026-12-09T13:16:04+08:00', metrics: { duration_ms: 900 }, content: { findings: 0 } },
            { step_name: 'Unclocked audit note', step_type: 'runtime_step', content: { order: 'first untimed result' } },
            { step_id: 'test-agent', step_name: 'Test Agent', step_type: 'agent', executor_name: 'Alpha Fixture Agent', success: true, created_at: '2026-12-09T13:16:03+08:00', metrics: { duration_ms: 1100 }, content: { tests: 42, failures: 0 } },
            { step_name: 'Legacy audit note', step_type: 'runtime_step', content: { order: 'second untimed result' } },
            { step_id: 'governance-team', step_name: 'Governance Team', step_type: 'team', executor_name: 'Gamma Fixture Team', success: true, created_at: '2026-12-09T13:16:05+08:00', metrics: { duration_ms: 1300 }, content: { checks: 8 } }
          ]
        }]
      }, {
        step_id: 'publish-verification-report',
        step_name: 'Publish Verification Report',
        step_type: 'agent',
        executor_name: 'Alpha Fixture Agent',
        success: true,
        created_at: '2026-12-09T13:16:07+08:00',
        metrics: { duration_ms: 800 },
        content: { report: 'PAY-482 verified' }
      }],
      step_executor_runs: [{ run_id: 'fixture-executor-run-1', executor_name: 'Alpha Fixture Agent' }],
      events: [{ event: 'workflow.completed', created_at: '2026-12-09T13:16:08+08:00' }],
      metrics: { input_tokens: 1250, output_tokens: 438, total_tokens: 1688 },
      session_state: { release_candidate: 'release/2026.12' }
    }), 900)
  }
  const compactionMatch = pathname.match(/^\/sessions\/([^/]+)\/compactions$/)
  if (compactionMatch) {
    const historySession = findWorkflowHistorySession(
      decodeURIComponent(compactionMatch[1]), url.searchParams.get('db_id')
    )
    if (historySession === workflowHistorySession && url.searchParams.get('type') === historySession.session_type) {
      return sendJson(response, 200, [{
        id: 'fixture-history-compaction',
        run_id: 'fixture-history-retries',
        messages_compacted: 5,
        tokens_before: 900,
        tokens_after: 300,
        archived: true,
        created_at: '2026-12-09T05:17:00Z'
      }])
    }
    return sendJson(response, 200, [])
  }
  const trace = {
    trace_id: 'fixture-trace-0248', name: 'Software delivery fixture', status: 'OK',
    duration: '4.2s', total_spans: 2, error_count: 0,
    run_id: 'fixture-workflow-run-0248', session_id: 'fixture-workflow-session',
    workflow_id: 'fixture-workflow',
    start_time: '2026-12-09T05:16:00Z', end_time: '2026-12-09T05:16:04Z',
    created_at: '2026-12-09T05:16:00Z'
  }
  const pageOf = (items) => ({
    data: items,
    meta: { page: 1, limit: 10, total_pages: items.length ? 1 : 0, total_count: items.length }
  })
  // Separate databases make these synthetic cases opt-in and preserve older fixtures.
  const observeScenario = observeDbs.indexOf(requestedDbId)
  const observeEdge = requestedDbId === observeEdgeDb
  const hasObserveScenario = observeScenario >= 0 || observeEdge
  const traceSessionHasSeveral = observeScenario === 3 || observeEdge
  const failedTrace = {
    trace_id: 'fixture-trace-failed-multilevel',
    name: observeEdge
      ? 'Failed release verification for a candidate spanning multiple retries, parallel checks, and recorded outcomes'
      : 'Failed release verification',
    status: 'ERROR', duration: '6s', total_spans: 5, error_count: observeEdge ? 3 : 1,
    run_id: 'fixture-workflow-run-0247', session_id: 'fixture-workflow-session',
    workflow_id: 'fixture-workflow', start_time: '2026-12-09T05:16:00.000Z',
    end_time: '2026-12-09T05:16:06.000Z', created_at: '2026-12-09T05:16:00.000Z'
  }
  const secondTrace = {
    ...failedTrace, trace_id: 'fixture-trace-followup', name: 'Successful retry verification', status: 'OK',
    duration: '2s', total_spans: 1, error_count: 0, run_id: 'fixture-workflow-run-0248',
    start_time: '2026-12-09T05:17:00.000Z', end_time: '2026-12-09T05:17:02.000Z',
    created_at: '2026-12-09T05:17:00.000Z'
  }
  const orphanTrace = {
    trace_id: 'fixture-trace-timing-unavailable', name: 'Verification without timing data',
    status: 'UNSET', duration: '0.75s', total_spans: 1, error_count: 0,
    session_id: 'fixture-orphan-session', created_at: '2026-12-09T05:18:00.000Z'
  }
  if (hasObserveScenario && pathname === '/traces') {
    const traces = traceSessionHasSeveral ? [failedTrace, secondTrace] : [failedTrace]
    if (observeEdge) traces.push(orphanTrace)
    const matches = traces.filter((item) => ['trace_id', 'run_id', 'session_id', 'status'].every(
      (key) => !url.searchParams.has(key) || url.searchParams.get(key) === item[key]
    ))
    const page = recordPage(url, matches, 10)
    if (observeEdge && url.searchParams.get('run_id') === failedTrace.run_id) {
      return setTimeout(() => sendJson(response, 200, page), 1800)
    }
    return sendJson(response, 200, page)
  }
  if (traceSessionHasSeveral && pathname === '/traces/fixture-trace-followup') {
    if (url.searchParams.has('run_id') && url.searchParams.get('run_id') !== secondTrace.run_id) {
      return sendJson(response, 404, { detail: 'Trace not found for this run.' })
    }
    return sendJson(response, 200, {
      ...secondTrace, input: { work_item: 'FIXTURE-482' }, output: { gate: 'passed' },
      tree: [{ id: 'followup-root', name: 'Successful retry', type: 'workflow', status: 'OK',
        duration: '2s', start_time: secondTrace.start_time, end_time: secondTrace.end_time,
        output: { tests: 42, failures: 0 } }]
    })
  }
  if (observeEdge && pathname === '/traces/fixture-trace-timing-unavailable') {
    if (url.searchParams.has('run_id')) return sendJson(response, 404, { detail: 'Trace has no associated run.' })
    return sendJson(response, 200, {
      id: 'fixture-span-no-timing', name: orphanTrace.name, type: 'tool', step_type: 'tool_call',
      status: orphanTrace.status, duration: orphanTrace.duration, input: null, output: null,
      metadata: { timing: 'unavailable' }, extra_data: { source: 'observe-edge-fixture' }
    })
  }
  if (hasObserveScenario && pathname === '/traces/fixture-trace-failed-multilevel') {
    if (traceSessionHasSeveral && url.searchParams.has('run_id') && url.searchParams.get('run_id') !== failedTrace.run_id) {
      return sendJson(response, 404, { detail: 'Trace not found for this run.' })
    }
    const detail = {
      ...failedTrace, input: { work_item: 'FIXTURE-482' }, error: 'Verification failed: candidate tests failed.',
      tree: [{
        id: 'failed-root', name: 'Release verification', type: 'workflow', status: 'ERROR', duration: '6s',
        start_time: failedTrace.start_time, end_time: failedTrace.end_time,
        spans: [{
          id: 'failed-review', name: 'Review candidate', type: 'step', status: 'ERROR', duration: '4s',
          start_time: '2026-12-09T05:16:01.000Z', end_time: '2026-12-09T05:16:05.000Z',
          spans: [{
            id: 'failed-tests', name: 'Run candidate tests', type: 'tool', status: 'ERROR', duration: '2s',
            start_time: '2026-12-09T05:16:02.000Z', end_time: '2026-12-09T05:16:04.000Z',
            input: { suite: 'retry' }, output: { passed: 41, failed: 1 }, error: 'Retry test failed.'
          }, {
            id: 'failed-model', name: 'Analyze results', type: 'model', status: 'OK', duration: '0.5s',
            start_time: '2026-12-09T05:16:04.000Z', end_time: '2026-12-09T05:16:04.500Z'
          }]
        }, {
          id: 'failed-report', name: 'Record failure', type: 'step', status: 'OK', duration: '0.5s',
          start_time: '2026-12-09T05:16:05.000Z', end_time: '2026-12-09T05:16:05.500Z'
        }]
      }]
    }
    if (observeEdge) return setTimeout(() => sendJson(response, 200, detail), 1800)
    return sendJson(response, 200, detail)
  }
  if (hasObserveScenario && pathname === '/trace_session_stats') {
    if (observeEdge && firstObserveAttempt(pathname)) {
      return sendJson(response, 503, { detail: 'Synthetic session statistics outage. Retry to recover.' })
    }
    const sessions = [{
      session_id: failedTrace.session_id, workflow_id: failedTrace.workflow_id, total_traces: traceSessionHasSeveral ? 2 : 1,
      first_trace_at: failedTrace.start_time, last_trace_at: traceSessionHasSeveral ? secondTrace.start_time : failedTrace.start_time
    }]
    if (observeEdge) sessions.push({
      session_id: orphanTrace.session_id, total_traces: 1,
      first_trace_at: orphanTrace.created_at, last_trace_at: orphanTrace.created_at
    })
    return sendJson(response, 200, recordPage(url, sessions, 10))
  }
  if (observeEdge && pathname.startsWith('/traces/')) {
    return sendJson(response, 404, { detail: 'Trace not found in this fixture database.' })
  }
  if (pathname === '/traces') {
    const filters = [['run_id', trace.run_id], ['session_id', trace.session_id], ['status', trace.status]]
    const matches = filters.every(([key, value]) => !url.searchParams.has(key) || url.searchParams.get(key) === value)
    return sendJson(response, 200, pageOf(matches ? [trace] : []))
  }
  if (pathname === '/traces/fixture-trace-0248') {
    return sendJson(response, 200, {
      ...trace,
      input: { work_id: 'DEMO-42' },
      output: { gate: 'passed' },
      tree: [{
        id: 'fixture-root-span', name: 'Software delivery workflow', type: 'workflow',
        status: 'OK', duration: '4.2s', start_time: trace.start_time, end_time: trace.end_time,
        spans: [{
          id: 'fixture-test-span', name: 'Candidate tests', type: 'step',
          status: 'OK', duration: '1.1s', start_time: trace.start_time, end_time: trace.end_time,
          output: { tests: 42, failures: 0 }
        }]
      }]
    })
  }
  if (pathname === '/trace_session_stats') {
    return sendJson(response, 200, pageOf([{
      session_id: trace.session_id, workflow_id: trace.workflow_id, total_traces: 1,
      first_trace_at: trace.start_time, last_trace_at: trace.start_time
    }]))
  }
  const evaluation = {
    id: 'fixture-eval-coverage', name: 'Candidate test coverage',
    eval_type: 'accuracy', agent_id: 'fixture-agent-alpha',
    evaluated_component_name: 'Alpha Fixture Agent', model_id: 'fixture-model',
    eval_data: { score: 4, max_score: 5, reasoning: 'The test covers the rejection path.' },
    eval_input: { input: 'Check the retry test', expected_output: 'Identify the rejection case', actual_output: 'The test rejects conflicting retry data.' },
    created_at: '2026-12-09T06:40:00Z'
  }
  if (pathname === '/eval-runs') {
    const filters = [['eval_types', evaluation.eval_type], ['agent_id', evaluation.agent_id], ['model_id', evaluation.model_id]]
    const matches = !url.searchParams.has('team_id') && !url.searchParams.has('workflow_id') &&
      filters.every(([key, value]) => !url.searchParams.has(key) || url.searchParams.get(key) === value)
    return sendJson(response, 200, pageOf(matches ? [evaluation] : []))
  }
  if (pathname === '/eval-runs/fixture-eval-coverage') return sendJson(response, 200, evaluation)

  const experiments = ['A', 'B'].map(variant => ({
    id: 'fixture-experiment-' + variant,
    name: variant === 'A' ? 'Fixture baseline' : 'Fixture candidate',
    dataset_id: 'fixture-testing', dataset_name: 'Fixture Testing',
    created_at: trace.created_at,
    metadata: { poc: 'agno', target: 'agent', dimension: 'testing', split: 'development', variant, runtime_code_revision: 'fixture-evaluator-v1' }
  }))
  if (pathname === '/factory/experiments/runs') {
    return sendJson(response, 200, { data: experiments, meta: { dataset_count: 1, returned_count: 2, truncated: false } })
  }
  const experiment = experiments.find(item => pathname ===
    `/factory/experiments/runs/${encodeURIComponent(item.dataset_name)}/${encodeURIComponent(item.name)}`)
  if (experiment) {
    const candidate = experiment.metadata.variant === 'B'
    const items = [{
      dataset_item_id: 'fixture-case-retry', metadata: {},
      input: 'Check coverage of conflicting retry data.', expected_output: 'Verify the rejection and unchanged original.',
      actual_output: candidate ? 'The retry is rejected.' : 'The retry is rejected and the first entry is unchanged.',
      scores: [{ id: experiment.id + '-score', name: 'finding_correct', value: candidate ? 0 : 1, data_type: 'NUMERIC', source: 'API' }]
    }]
    return sendJson(response, 200, { ...experiment, items, meta: { returned_count: items.length, truncated: false } })
  }

  const edgeStart = url.searchParams.get('starting_date') || observeEdgeDates[0]
  const edgeEnd = url.searchParams.get('ending_date') || observeEdgeDates.at(-1)
  const edgeDatesInRange = observeEdge ? observeEdgeDates.filter((date) => date >= edgeStart && date <= edgeEnd) : []
  const edgeActiveDays = edgeDatesInRange.filter((date) => date !== observeEdgeZeroDate).length
  if (pathname === '/metrics') {
    const start = url.searchParams.get('starting_date') || '2026-11-17'
    const end = url.searchParams.get('ending_date') || '2026-11-18'
    if (hasObserveScenario) {
      if (observeEdge && url.searchParams.get('table') === 'fixture-missing-table') {
        return sendJson(response, 404, { detail: 'Synthetic daily metrics table not found.' })
      }
      const requestedDates = [...new Set([start, end])]
      const dates = observeEdge ? edgeDatesInRange : requestedDates
      const rows = dates.map((date, index) => {
        const base = {
          date, agent_runs_count: 2, agent_sessions_count: 1, team_runs_count: 1,
          team_sessions_count: 1, workflow_runs_count: 1, workflow_sessions_count: 1,
          users_count: 1, created_at: `${date}T00:00:00Z`, updated_at: `${date}T23:59:59Z`
        }
        if (observeScenario === 2 || (observeEdge && date === observeEdgeZeroDate)) return {
          ...base, agent_runs_count: 0, agent_sessions_count: 0, team_runs_count: 0,
          team_sessions_count: 0, workflow_runs_count: 0, workflow_sessions_count: 0,
          users_count: 0, token_metrics: { input_tokens: 0, output_tokens: 0, total_tokens: 0 }, model_metrics: []
        }
        if (observeScenario === 1 && index === dates.length - 1) return {
          ...base, token_metrics: { input_tokens: 300 }, model_metrics: []
        }
        return {
          ...base, token_metrics: { input_tokens: 300, output_tokens: 100, total_tokens: 400 },
          model_metrics: [{ model_id: 'fixture-model', model_provider: 'fixture', input_tokens: 300, output_tokens: 100, total_tokens: 400 }]
        }
      })
      const result = { metrics: rows, updated_at: '2026-12-09T00:00:00Z' }
      if (observeEdge && dates.length === 1 && dates[0] === observeEdgeDates[0]) {
        return setTimeout(() => sendJson(response, 200, result), 1800)
      }
      return sendJson(response, 200, result)
    }
    const rows = start === end
      ? [{
          date: start,
          agent_runs_count: 2,
          agent_sessions_count: 1,
          team_runs_count: 0,
          team_sessions_count: 0,
          workflow_runs_count: 0,
          workflow_sessions_count: 0,
          users_count: 0,
          token_metrics: { input_tokens: 3, output_tokens: 5 },
          model_metrics: [],
          created_at: `${start}T00:00:00Z`,
          updated_at: `${start}T23:59:59Z`
        }]
      : [start, end].map((date) => ({
          date,
          agent_runs_count: 2,
          agent_sessions_count: 1,
          team_runs_count: 0,
          team_sessions_count: 0,
          workflow_runs_count: 0,
          workflow_sessions_count: 0,
          users_count: 0,
          token_metrics: { input_tokens: 3, output_tokens: 5 },
          model_metrics: [],
          created_at: `${date}T00:00:00Z`,
          updated_at: `${date}T23:59:59Z`
        }))
    return sendJson(response, 200, { metrics: rows, updated_at: '2026-11-22T00:00:00Z' })
  }
  if (pathname.startsWith('/os/metrics/')) {
    const metric = pathname.split('/').at(-1)
    const common = { window_days: observeEdge ? edgeDatesInRange.length : 1, updated_at: '2026-11-22T00:00:00Z' }
    if (hasObserveScenario && metric === 'latency') {
      if (observeEdge && edgeDatesInRange.length === observeEdgeDates.length && firstObserveAttempt(pathname)) {
        return sendJson(response, 504, { detail: 'Synthetic latency timeout. Retry to recover.' })
      }
      const dates = observeEdge ? edgeDatesInRange : [
        url.searchParams.get('starting_date') || '2026-11-17', url.searchParams.get('ending_date') || '2026-11-18'
      ]
      const zero = observeScenario === 2 || (observeEdge && edgeActiveDays === 0)
      const missing = observeScenario === 1
      return sendJson(response, 200, {
        window_days: observeEdge ? dates.length : 2, updated_at: '2026-12-09T00:00:00Z',
        runs_count: observeEdge ? edgeActiveDays * 4 : (zero ? 0 : 4),
        ...(missing ? {} : { avg_duration_ms: zero ? 0 : 1200, median_duration_ms: zero ? 0 : 1000,
          p95_duration_ms: zero ? 0 : 2200, max_duration_ms: zero ? 0 : 2500,
          avg_time_to_first_token_ms: zero ? 0 : 120, p95_time_to_first_token_ms: zero ? 0 : 220,
          avg_model_call_ms: zero ? 0 : 600, p95_model_call_ms: zero ? 0 : 900 }),
        metrics: [...new Set(dates)].map((date, index) => {
          if (observeEdge && date === observeEdgeZeroDate) return { date, runs_count: 0 }
          const variation = observeEdge ? observeEdgeDates.indexOf(date) * 50 : 0
          return {
            date, runs_count: zero ? 0 : (observeEdge ? 4 : 2),
            ...(!missing || index === 0 ? { median_duration_ms: zero ? 0 : 1000 + variation, p95_duration_ms: zero ? 0 : 2200 - variation } : {})
          }
        })
      })
    }
    if (hasObserveScenario && ['runs', 'sessions', 'tokens', 'models'].includes(metric)) {
      const zero = observeScenario === 2
      const missing = observeScenario === 1
      const singleDay = url.searchParams.get('starting_date') === url.searchParams.get('ending_date')
      const days = observeEdge ? edgeActiveDays : (singleDay ? 1 : 2)
      const runCount = zero ? 0 : days * 4
      const sessionCount = zero ? 0 : days * 3
      const tokenCount = zero ? 0 : days * 400
      if (metric === 'runs') return sendJson(response, 200, {
        ...common, total_runs: runCount, ...(missing ? {} : { success_rate: zero || observeEdge ? 0 : 75 }),
        previous_total_runs: 0, change_percent: zero ? 0 : 100, metrics: []
      })
      if (metric === 'sessions') return sendJson(response, 200, {
        ...common, total_sessions: sessionCount, previous_total_sessions: 0,
        change_percent: zero ? 0 : 100, metrics: []
      })
      if (metric === 'tokens') return sendJson(response, 200, {
        ...common, ...(missing ? {} : { total_tokens: tokenCount }), previous_total_tokens: 0,
        change_percent: zero ? 0 : 100, metrics: []
      })
      return sendJson(response, 200, {
        ...common, total_model_runs: zero ? 0 : days * 2,
        models: zero || missing ? [] : [{ model_id: 'fixture-model', model_provider: 'fixture', runs_count: days * 2, runs_share: 100 }]
      })
    }
    if (metric === 'runs') {
      return sendJson(response, 200, {
        ...common,
        total_runs: 2,
        success_rate: 0,
        previous_total_runs: 0,
        change_percent: 100,
        metrics: [{ date: '2026-11-22', runs_count: 2, status_metrics: { ERROR: 2 } }]
      })
    }
    if (metric === 'latency') {
      return sendJson(response, 200, {
        ...common,
        runs_count: 2,
        avg_duration_ms: 500,
        median_duration_ms: 500,
        p95_duration_ms: 500,
        max_duration_ms: 500,
        avg_time_to_first_token_ms: 100,
        p95_time_to_first_token_ms: 100,
        avg_model_call_ms: 250,
        p95_model_call_ms: 250,
        metrics: [{ date: '2026-11-22', runs_count: 2, avg_duration_ms: 500 }]
      })
    }
    if (metric === 'models') {
      return sendJson(response, 200, {
        ...common,
        total_model_runs: 2,
        models: [{ model_id: 'fixture-model', model_provider: 'fixture', runs_count: 2, runs_share: 100 }]
      })
    }
    if (metric === 'sessions') {
      return sendJson(response, 200, {
        ...common,
        total_sessions: 1,
        previous_total_sessions: 0,
        change_percent: 100,
        metrics: [{ date: '2026-11-22', sessions_count: 1 }]
      })
    }
    if (metric === 'tokens') {
      return sendJson(response, 200, {
        ...common,
        total_tokens: 8,
        previous_total_tokens: 0,
        change_percent: 100,
        metrics: [{ date: '2026-11-22', tokens_count: 8 }]
      })
    }
    if (metric === 'users') {
      return sendJson(response, 503, { detail: 'Fixture user directory is not configured.' })
    }
  }
  if (pathname === '/memories' || pathname === '/learnings') {
    const sample = pathname === '/memories' ? {
      memory_id: 'fixture-release-memory',
      memory: 'The review checks retry behavior before recording release evidence.',
      topics: ['release review', 'retry'],
      agent_id: 'fixture-agent-alpha',
      updated_at: '2026-12-09T05:17:00Z'
    } : {
      learning_id: 'fixture-release-learning',
      learning_type: 'learned_knowledge',
      namespace: 'release_verification',
      content: { title: 'Retry evidence', insight: 'Include the check result and evidence source.' },
      updated_at: '2026-12-09T05:17:00Z'
    }
    const dbId = url.searchParams.get('db_id')
    if (dbId === 'fixture-db-403') return sendJson(response, 403, { detail: 'Fixture database is forbidden.' })
    return sendJson(response, 200, recordPage(url, !dbId || dbId === desktopDb ? [sample] : []))
  }
  if (pathname === '/knowledge/config') {
    const dbId = url.searchParams.get('db_id')
    if (!dbId) return sendJson(response, 503, { detail: 'Choose a fixture Knowledge database.' })
    if (dbId !== desktopDb) return sendJson(response, 404, { detail: 'Fixture database has no Knowledge instance.' })
    return sendJson(response, 200, {
      name: 'Release verification',
      knowledge_id: 'fixture-review-knowledge',
      vector_dbs: [{ id: 'fixture-review-index', name: 'Review index', search_types: ['vector'] }],
      readers: [],
      chunkers: []
    })
  }
  if (pathname === '/knowledge/content') {
    return sendJson(response, 200, recordPage(url, url.searchParams.get('db_id') === desktopDb ? [{
      id: 'fixture-checklist',
      name: 'Release verification checklist',
      description: 'A fixture source describing the retry and release checks.',
      type: 'text',
      status: 'completed',
      metadata: { source: 'Synthetic document', revision: 'fixture-revision' },
      updated_at: '2026-12-09T05:17:00Z'
    }] : []))
  }
  if (pathname === '/knowledge/search' && request.method === 'POST') {
    return sendJson(response, 200, recordPage(url, [{
      id: 'fixture-checklist-excerpt',
      name: 'Release verification checklist',
      content_id: 'fixture-checklist',
      content_origin: 'Synthetic document',
      content: 'Record the retry check and the reviewed release notes before sign-off.',
      reranking_score: 0.92
    }]))
  }
  if (pathname.startsWith('/filesystem/')) {
    const agent = url.searchParams.get('agent_id')
    const namespace = url.searchParams.get('namespace')
    if ((!agent && !namespace) || (agent && namespace)) return sendJson(response, 422, { detail: 'Choose one fixture scope.' })
    if (agent !== 'fixture-agent-alpha' && namespace !== 'release') {
      return sendJson(response, 404, { detail: 'This scope does not have a FileSystem.' })
    }
    const file = { path: 'review/checklist.txt', type: 'file', size_bytes: 70, version: 1, updated_at: 1796793420 }
    const text = 'Release verification\nRetry behavior passed.\nRelease note reviewed.\n'
    const directory = url.searchParams.get('directory') || ''
    const query = url.searchParams.get('query')?.toLowerCase() || ''
    if (pathname === '/filesystem/content') {
      if (url.searchParams.get('path') !== file.path) return sendJson(response, 404, { detail: 'Fixture file not found.' })
      return sendJson(response, 200, {
        ...file, content: text, line_count: 3, truncated: false, offset: 0, next_offset: null
      })
    }
    const entries = pathname === '/filesystem/entries'
      ? (directory ? directory === 'review' ? [file] : [] : [{ path: 'review', type: 'directory' }])
      : pathname === '/filesystem/search'
        ? (query && text.toLowerCase().includes(query)
          ? [{ ...file, line: 2, snippet: 'Retry behavior passed.', match_count: 1 }] : [])
        : (file.path.includes(query) ? [file] : [])
    const page = recordPage(url, entries)
    return sendJson(response, 200, { entries: page.data, meta: page.meta, directory })
  }
  if (pathname === '/approvals') {
    const status = url.searchParams.get('status')
    return sendJson(response, 200, recordPage(url, [{
      id: 'fixture-approval-release',
      status: 'pending',
      source_type: 'workflow',
      source_name: 'Fixture Workflow',
      approval_type: 'confirmation',
      pause_type: 'confirmation',
      run_status: 'PAUSED',
      workflow_id: 'fixture-workflow',
      session_id: 'fixture-workflow-team-session',
      run_id: 'fixture-workflow-run-0246',
      created_at: 1796793180
    }].filter((record) => !status || record.status === status)))
  }
  if (pathname === '/schedules') {
    const enabled = url.searchParams.get('enabled')
    return sendJson(response, 200, recordPage(url, [{
      id: 'fixture-schedule-review',
      name: 'Daily verification review',
      enabled: true,
      timezone: 'Asia/Taipei',
      cron_expr: '0 9 * * 1-5',
      target_type: 'workflow',
      target_id: 'fixture-workflow'
    }].filter((record) => enabled === null || String(record.enabled) === enabled)))
  }
  if (pathname === '/schedules/fixture-schedule-review/runs') {
    return sendJson(response, 200, recordPage(url, [{
      id: 'fixture-schedule-execution',
      schedule_id: 'fixture-schedule-review',
      status: 'completed',
      status_code: 200,
      attempt: 1,
      triggered_at: 1796793300,
      completed_at: 1796793420,
      session_id: 'fixture-workflow-team-session',
      run_id: 'fixture-workflow-run-0248'
    }]))
  }
  if (pathname === '/queue/stats') {
    return sendJson(response, 200, { counts: { queued: 2, running: 1, completed: 18 }, oldest_queued_age_seconds: 12 })
  }
  if (pathname === '/queue/jobs') {
    const statuses = ['queued', 'running', ...Array(18).fill('completed'), 'queued']
    return sendJson(response, 200, recordPage(url, statuses.map((status, index) => ({
      id: `fixture-job-${index + 1}`,
      job_type: 'workflow_run',
      component_type: 'workflow',
      component_id: 'fixture-workflow',
      status,
      attempt: status === 'queued' ? 0 : 1,
      max_attempts: 3,
      created_at: 1796793420 - index * 60,
      payload: { synthetic_private_value: true }
    }))))
  }
  if (pathname === '/components' || pathname === '/service-accounts') {
    return sendJson(response, 200, recordPage(url, []))
  }
  if (pathname === '/registry') {
    const type = url.searchParams.get('type')
    const name = url.searchParams.get('name')?.toLowerCase()
    return sendJson(response, 200, recordPage(url, [{
      id: 'fixture-registry-review',
      name: 'verify_release',
      type: 'function',
      description: 'Synthetic registry entry for release verification.'
    }].filter((record) => (!type || type === record.type) && (!name || record.name.includes(name))), 10))
  }

  return sendJson(response, 404, { detail: 'Fixture route not found.' })
})

server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`Mock AgentOS fixture listening on ${port}\n`)
})
