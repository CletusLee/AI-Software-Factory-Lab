import http from 'node:http'

const tenant = process.env.UPSTREAM_TENANT || 'unknown'
const port = Number(process.env.PORT || 8080)
const requiredToken = process.env.UPSTREAM_BEARER_TOKEN || ''
const calls = []

const dbId = `${tenant}-db`
const agentId = `${tenant}-assistant`
const teamId = `${tenant}-team`
const workflowId = `${tenant}-delivery`

const agents = [
  {
    id: agentId,
    name: `${tenant.toUpperCase()} Assistant`,
    db_id: dbId,
    description: `Mock AgentOS 3.2.1 agent for tenant ${tenant}`,
    model: { name: 'mock-model', model: 'gpt-4o-mini', provider: 'OpenAI' },
    tools: { tools: [] }
  }
]

const teams = [
  {
    id: teamId,
    name: `${tenant.toUpperCase()} Delivery Team`,
    db_id: dbId,
    description: `Mock Agno Team for tenant ${tenant}`,
    model: { name: 'mock-model', model: 'gpt-4o-mini', provider: 'OpenAI' },
    members: []
  }
]

const workflows = [
  {
    id: workflowId,
    name: `${tenant.toUpperCase()} Software Delivery`,
    db_id: dbId,
    description: `Mock workflow for tenant ${tenant}`,
    steps: []
  }
]

const emptyPaged = { data: [], meta: { page: 1, limit: 20, total_pages: 1, total_count: 0 } }

const sendJson = (res, status, payload) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(payload))
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`)
  const pathname = url.pathname.replace(/\/+$/, '') || '/'

  if (pathname === '/__test/calls') {
    return sendJson(res, 200, { tenant, count: calls.length, calls })
  }
  if (pathname === '/__test/reset' && req.method === 'POST') {
    calls.length = 0
    return sendJson(res, 200, { ok: true })
  }
  if (pathname === '/health') {
    return sendJson(res, 200, { status: 'ok', tenant })
  }
  if (requiredToken && req.headers.authorization !== `Bearer ${requiredToken}`) {
    calls.push({ method: req.method, path: pathname, auth: 'missing_or_invalid' })
    return sendJson(res, 401, { error: 'unauthorized' })
  }

  calls.push({ method: req.method, path: pathname, auth: 'ok' })

  if (pathname === '/info') {
    return sendJson(res, 200, { name: `${tenant}-agentos`, version: '3.2.1', os_id: `${tenant}-uat` })
  }
  if (pathname === '/config') {
    return sendJson(res, 200, {
      os_id: `${tenant}-uat`,
      name: `${tenant.toUpperCase()} AgentOS`,
      description: `Local E2E upstream for tenant ${tenant}`,
      available_models: ['gpt-4o-mini'],
      chat: { quick_prompts: {} },
      session: { dbs: [{ db_id: dbId }] },
      memory: { dbs: [{ db_id: dbId }] },
      knowledge: { dbs: [{ db_id: dbId }] },
      evals: { dbs: [{ db_id: dbId }] },
      metrics: { dbs: [{ db_id: dbId }] },
      traces: { dbs: [{ db_id: dbId }] },
      agents: agents.map(a => ({ id: a.id, name: a.name, db_id: a.db_id })),
      teams: teams.map(t => ({ id: t.id, name: t.name, db_id: t.db_id })),
      workflows: workflows.map(w => ({ id: w.id, name: w.name, db_id: w.db_id }))
    })
  }
  if (pathname === '/agents') return sendJson(res, 200, agents)
  if (pathname === `/agents/${agentId}`) return sendJson(res, 200, agents[0])
  if (pathname === '/teams') return sendJson(res, 200, teams)
  if (pathname === `/teams/${teamId}`) return sendJson(res, 200, teams[0])
  if (pathname === '/workflows') return sendJson(res, 200, workflows)
  if (pathname === `/workflows/${workflowId}`) return sendJson(res, 200, workflows[0])
  if (pathname === '/sessions') return sendJson(res, 200, emptyPaged)
  if (pathname === '/knowledge/content') return sendJson(res, 200, emptyPaged)
  if (pathname === '/knowledge/config') return sendJson(res, 200, { readers: {}, chunkers: {}, filters: [], vector_dbs: [] })
  if (pathname === '/eval-runs') return sendJson(res, 200, emptyPaged)
  if (pathname === '/metrics') return sendJson(res, 200, { metrics: [] })
  if (pathname === '/traces') return sendJson(res, 200, emptyPaged)
  if (pathname === '/approvals') return sendJson(res, 200, emptyPaged)
  if (pathname === '/schedules') return sendJson(res, 200, emptyPaged)
  if (pathname === '/queue/stats') return sendJson(res, 200, { counts: { queued: 0, running: 0, completed: 0, failed: 0 } })
  if (pathname === '/queue/jobs') return sendJson(res, 200, emptyPaged)

  if (req.method === 'POST' && /^\/(agents|teams|workflows)\/[^/]+\/runs$/.test(pathname)) {
    const runId = `run-${tenant}-${Date.now()}`
    const sessionId = `sess-${tenant}`
    const reply = `(${tenant.toUpperCase()} Mock AgentOS) 已收到你的訊息。`
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache',
      connection: 'keep-alive'
    })
    res.write(`event: RunStarted\ndata: ${JSON.stringify({ event: 'RunStarted', run_id: runId, session_id: sessionId, created_at: Math.floor(Date.now() / 1000) })}\n\n`)
    res.write(`event: RunContent\ndata: ${JSON.stringify({ event: 'RunContent', run_id: runId, session_id: sessionId, content: reply })}\n\n`)
    res.write(`event: RunCompleted\ndata: ${JSON.stringify({ event: 'RunCompleted', run_id: runId, session_id: sessionId, content: reply })}\n\n`)
    res.end()
    return
  }

  return sendJson(res, 200, emptyPaged)
})

server.listen(port, '0.0.0.0', () => {
  console.log(`upstream-${tenant} listening on ${port}`)
})
