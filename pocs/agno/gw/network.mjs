import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { get } from 'node:https'
const token = readFileSync('/tokens/payment', 'utf8').trim()
const edge = 'https://knowledge.gw.test:9443'
const path = '/agents/impact-analysis'
const headers = { Authorization: 'Bearer ' + token }
assert.equal((await fetch(edge + path, { headers })).status, 200)
for (const url of [
  'http://provider:8000',
  'https://provider:8443',
  'http://native:8000',
  'http://apisix:9080',
  'http://apisix:19082'
]) {
  for (const auth of [headers, {}, { Authorization: 'Bearer old-key' }]) {
    await assert.rejects(
      fetch(url + path + '/runs', {
        method: 'POST',
        headers: auth,
        body: new URLSearchParams({ message: 'denied' }),
        signal: AbortSignal.timeout(3000)
      }),
      (e) => ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN'].includes(e.cause?.code)
    )
  }
}
await assert.rejects(
  new Promise((resolve, reject) =>
    get('https://control:8443/internal/v1/authorize', { headers, maxVersion: 'TLSv1.2' }, resolve).on(
      'error',
      reject
    )
  ),
  (e) => /alert handshake failure/i.test(e.message)
)
console.log('Consumer: gateway metadata OK, private names/ports inaccessible, auth requires mTLS')
