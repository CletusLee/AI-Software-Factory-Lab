import { createServer } from 'node:http'

const port = Number(process.env.PORT || 7777)
const attempts = new Map()

const databases = [
  ['fixture-db-slow-a', 'Slow database A'],
  ['fixture-db-fast-b', 'Fast database B'],
  ['fixture-db-403', 'Forbidden database'],
  ['fixture-db-503-once', 'Retry after 503'],
  ['fixture-db-drop-once', 'Retry after disconnect']
].map(([db_id, display_name]) => ({
  db_id,
  domain_config: { display_name }
}))

const fixtureAgents = [
  { id: 'fixture-agent-alpha', name: 'Alpha Fixture Agent' },
  { id: 'fixture-agent-beta', name: 'Beta Fixture Agent' }
]
const fixtureTeams = [
  { id: 'fixture-team-gamma', name: 'Gamma Fixture Team' }
]

const factoryAgentDefinition = (component) => ({
  ...component,
  group: 'Fixture',
  summary: 'Synthetic detail used to verify Workflow component switching.',
  inputs: 'Fixture input',
  outputs: 'Fixture output',
  skills: [],
  instructions: 'Never execute; this record exists only for UI verification.',
  revision: 'fixture-revision',
  source: 'fixture'
})
const runtimeComponent = (component) => ({
  ...component,
  model: { name: 'FixtureModel', model: 'fixture-model', provider: 'fixture' },
  tools: []
})

const sendJson = (response, status, body) => {
  if (response.destroyed) return
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(JSON.stringify(body))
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
    return [{
      run_id: `${session_id}-run`,
      session_id,
      [`${type}_id`]: session.component_id,
      status: 'COMPLETED',
      created_at: session.created_at + 30
    }]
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

const server = createServer((request, response) => {
  const url = new URL(request.url || '/', `http://127.0.0.1:${port}`)
  const pathname = url.pathname.replace(/\/$/, '') || '/'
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
      available_models: []
    })
  }
  if (pathname === '/factory/revision') {
    return sendJson(response, 200, { revision: 'fixture-revision' })
  }
  if (pathname === '/agents') {
    return sendJson(response, 200, fixtureAgents)
  }
  if (pathname === '/teams') return sendJson(response, 200, fixtureTeams)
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
      ? sendJson(response, 200, { ...runtimeComponent(component), mode: 'coordinate', members: [] })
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
          members: [],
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
      revision: 'fixture-revision',
      steps: [{ id: 'secondary-proof-step', name: 'Secondary proof step', type: 'agent', ref: 'fixture-agent-beta' }]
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
    const matchingSessions = [...fixtureLaunchSessions.values(), ...workflowFixtureSessions].filter((session) =>
      session.session_type === type && (!componentId || session.component_id === componentId)
    ).sort((left, right) => right.created_at - left.created_at)
    const page = Number(url.searchParams.get('page') || 1)
    const limit = Number(url.searchParams.get('limit') || 5)
    return sendJson(response, 200, {
      data: matchingSessions.slice((page - 1) * limit, page * limit),
      meta: { page, limit, total_pages: Math.ceil(matchingSessions.length / limit), total_count: matchingSessions.length }
    })
  }
  const sessionRunsMatch = pathname.match(/^\/sessions\/([^/]+)\/(runs|run-previews)$/)
  if (sessionRunsMatch) {
    const sessionId = decodeURIComponent(sessionRunsMatch[1])
    const session = findFixtureSession(sessionId)
    if (!session || url.searchParams.has('db_id')) {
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
      ? runs.map(({ run_id, session_id, status, created_at, workflow_id }) =>
          ({ run_id, session_id, status, created_at, workflow_id }))
      : runs)
  }
  const sessionRunMatch = pathname.match(/^\/sessions\/([^/]+)\/runs\/([^/]+)$/)
  if (sessionRunMatch) {
    const sessionId = decodeURIComponent(sessionRunMatch[1])
    const runId = decodeURIComponent(sessionRunMatch[2])
    const session = findFixtureSession(sessionId)
    const type = url.searchParams.get('type')
    const run = session && fixtureSessionRuns(session, type).find(({ run_id }) => run_id === runId)
    if (!run || url.searchParams.has('db_id')) {
      return sendJson(response, 404, { detail: 'Fixture run not found.' })
    }
    if (fixtureLaunchRuns.get(runId)?.run === run) return sendJson(response, 200, run)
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
  if (/^\/sessions\/[^/]+\/compactions$/.test(pathname)) {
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

  if (pathname === '/metrics') {
    const start = url.searchParams.get('starting_date') || '2026-11-17'
    const end = url.searchParams.get('ending_date') || '2026-11-18'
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
    const common = { window_days: 1, updated_at: '2026-11-22T00:00:00Z' }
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
  if (pathname === '/approvals' || pathname === '/queue') {
    return sendJson(response, 503, { detail: 'Fixture capability is disabled.' })
  }
  if (pathname === '/registry') {
    return sendJson(response, 200, { data: [], meta: { page: 1, limit: 10, total_pages: 0, total_count: 0 } })
  }

  return sendJson(response, 404, { detail: 'Fixture route not found.' })
})

server.listen(port, '0.0.0.0', () => {
  process.stdout.write(`Mock AgentOS fixture listening on ${port}\n`)
})
