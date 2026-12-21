import { observeRun } from './status.mjs'
import { createServer } from 'node:https'
import { request } from 'node:http'
import { identity, peer, signedClaims, call } from './tls.mjs'

// Best effort completion report. Loss leaves quota pending and reads denied.
// Avoid buffering a stream or waiting on the policy store in the execution path.
function report(token, claims, upstream) {
  if (claims.action !== 'invoke' || upstream.statusCode !== 200) return
  observeRun(upstream, (runId, status) => {
    call('provider', 'https://control:8443/internal/v1/report', {
      method: 'POST',
      body: JSON.stringify({ token, runId, status })
    })
      .then((r) => {
        if (r.status !== 204) throw Error()
      })
      .catch(() => console.error('report_pending', claims.correlationId))
  })
}

createServer(identity('provider'), (req, res) => {
  res.setHeader('Cache-Control', 'no-store')
  const source = peer(req)
  const auth = req.headers.authorization
  let claims
  try {
    if (
      !['management', 'apisix'].includes(source) ||
      req.headersDistinct.authorization?.length !== 1 ||
      !auth.startsWith('Bearer ')
    )
      throw Error()
    claims = signedClaims(auth.slice(7))
    if (claims.method !== req.method || claims.path !== req.url) throw Error()
  } catch {
    return res.writeHead(401).end()
  }
  const headers = { authorization: auth, 'x-gw-source': source }
  for (const k of ['content-type', 'content-length', 'accept'])
    if (req.headers[k]) headers[k] = req.headers[k]
  const native = request(
    { host: '127.0.0.1', port: 8000, path: req.url, method: req.method, headers },
    (upstream) => {
      res.writeHead(upstream.statusCode, {
        'Content-Type': upstream.headers['content-type'] || 'application/json'
      })
      upstream.on('error', () => res.destroy())
      report(auth.slice(7), claims, upstream)
      upstream.pipe(res)
    }
  )
  native.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(503).end()))
  res.on('close', () => {
    if (!res.writableFinished) native.destroy()
  })
  req.pipe(native)
}).listen(8443)
