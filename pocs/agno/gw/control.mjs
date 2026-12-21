import { createServer } from 'node:https'
import { randomUUID } from 'node:crypto'
import { identity, peer, signedClaims, call } from './tls.mjs'
import { policy, demo, registry } from './fixture.mjs'
import { accept, initDispatch, reconcile } from './dispatch.mjs'

await policy.init()
await initDispatch()
// Local compose only. Never replace an existing policy during restart.
if (!(await registry())) await policy.replace(demo())

createServer(identity('control'), async (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  const correlationId = randomUUID()
  function fail(status, code) {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ code, correlationId }))
  }
  try {
    if (
      ['/internal/v1/invoke', '/internal/v1/manage'].includes(req.url) &&
      req.method === 'POST' &&
      peer(req) === 'ui'
    ) {
      const parts = []
      let size = 0
      for await (const part of req) {
        size += part.length
        if (size > 131072) return fail(400, 'invalid_input')
        parts.push(part)
      }
      const input = JSON.parse(Buffer.concat(parts))
      if (req.url === '/internal/v1/manage') {
        const { runtimeId, subject, action, method, path, message, tenantId } = input
        if (!runtimeId || runtimeId !== process.env.GW_PROVIDER_RUNTIME_ID || tenantId !== 'knowledge')
          return fail(403, 'invalid_target')
        const { token } = await policy.management({
          runtimeId: 'knowledge',
          subject,
          action,
          method,
          path,
          tenantId,
          correlationId
        })
        const headers = { Authorization: 'Bearer ' + token }
        let body
        if (method === 'POST' && path.endsWith('/runs')) {
          if (typeof message !== 'string' || !message.trim() || Buffer.byteLength(message) > 65536)
            return fail(400, 'invalid_input')
          body = new URLSearchParams({ message, stream: 'false' }).toString()
          headers['Content-Type'] = 'application/x-www-form-urlencoded'
          headers['Content-Length'] = Buffer.byteLength(body)
        }
        const result = await call('management', 'https://provider:8443' + path, {
          method,
          headers,
          body
        })
        if (result.status !== 200)
          return fail(result.status >= 400 ? result.status : 503, 'management_failed')
        return res.writeHead(200, { 'Content-Type': 'application/json' }).end(result.body)
      }
      const receipt = await accept(input)
      res.writeHead(202, { 'Content-Type': 'application/json' }).end(JSON.stringify(receipt))
      return
    }
    if (req.url === '/internal/v1/report' && req.method === 'POST' && peer(req) === 'provider') {
      let data = ''
      for await (const part of req) {
        data += part
        if (data.length > 8192) return fail(400, 'invalid_report')
      }
      const { token, status, runId } = JSON.parse(data)
      const claims = signedClaims(token)
      await policy.finish({ claims, status, runId })
      await reconcile({ claims, status, runId })
      res.writeHead(204).end()
      return
    }
    if (peer(req) !== 'apisix' || req.url !== '/internal/v1/authorize' || req.method !== 'GET')
      return fail(403, 'denied')
    if (Object.values(req.headersDistinct).some((v) => v.length !== 1)) return fail(400, 'duplicate')
    const h = req.headers
    const { token } = await policy.authorize({
      correlationId,
      authorization: h.authorization,
      host: h['x-forwarded-host'],
      method: h['x-forwarded-method'],
      path: h['x-forwarded-uri'],
      context: h['x-execution-context'],
      operationId: h['x-operation-id']
    })
    res.writeHead(200, { Authorization: 'Bearer ' + token }).end()
  } catch (e) {
    fail(e.status || 503, e.status ? e.code : 'unavailable')
  }
}).listen(8443)
