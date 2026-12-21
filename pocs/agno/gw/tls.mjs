import { readFileSync } from 'node:fs'
import { createPublicKey, verify } from 'node:crypto'
import { request } from 'node:https'

export const cert = (file) => readFileSync('/certs/' + file, 'utf8').trim()
export const identity = (name) => ({
  key: cert(name + '.key'),
  cert: cert(name + '.pem'),
  ca: cert('ca.pem'),
  minVersion: 'TLSv1.2',
  rejectUnauthorized: true,
  requestCert: true
})
export const peer = (req) => req.socket.getPeerCertificate().subject?.CN
const keys = new Map(
  (process.env.GW_KEY_IDS || 'gw-1').split(',').map((kid) => [kid, createPublicKey(cert(kid + '.pem'))])
)

// Claims and resource binding are checked again at the native ASGI boundary.
export function signedClaims(token) {
  const parts = token.split('.')
  if (parts.length !== 3 || !parts.every((x) => /^[\w-]+$/.test(x))) throw Error('format')
  const [header, payload, sig] = parts
  const { alg, kid, typ } = JSON.parse(Buffer.from(header, 'base64url'))
  if (
    alg !== 'RS256' ||
    typ !== 'JWT' ||
    !keys.has(kid) ||
    Buffer.from(sig, 'base64url').toString('base64url') !== sig ||
    !verify(
      'RSA-SHA256',
      Buffer.from(header + '.' + payload),
      keys.get(kid),
      Buffer.from(sig, 'base64url')
    )
  )
    throw Error('signature')
  const c = JSON.parse(Buffer.from(payload, 'base64url'))
  if (c.iss !== 'agno-control-plane' || c.aud !== 'knowledge' || c.environment !== 'uat')
    throw Error('scope')
  return c
}

export function call(name, url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      { ...identity(name), method, headers, signal: AbortSignal.timeout(5000) },
      (res) => {
        const chunks = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('error', reject)
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }))
      }
    )
    req.on('error', reject)
    req.end(body)
  })
}
