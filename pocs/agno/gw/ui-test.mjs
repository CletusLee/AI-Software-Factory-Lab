// Exercise the trusted UI-server boundary without exposing user sessions to this fixture.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { call } from './tls.mjs'
async function post(path, body, expected = 200) {
  const result = await call('ui', 'https://control:8443/internal/v1/' + path, {
    method: 'POST',
    body: JSON.stringify(body)
  })
  assert.equal(result.status, expected, path + ' returned ' + result.status + ' expected ' + expected)
  return JSON.parse(result.body)
}
const base = { runtimeId: 'knowledge', tenantId: 'knowledge', subject: 'developer', method: 'GET' }
const workspace = { ...base, action: 'workspace', path: '/agents/impact-analysis' }
await post('manage', { ...base, action: 'probe', path: '/health' })
await post('manage', { ...workspace, action: 'probe' }, 403)
await post('manage', { ...workspace, tenantId: 'payment' }, 403)
await post('manage', workspace)
const run = await post('manage', {
  ...workspace,
  method: 'POST',
  path: workspace.path + '/runs',
  message: 'fixture'
})
const lookup = { ...workspace, path: workspace.path + '/runs/' + run.run_id }
await post('manage', lookup)
await post('manage', { ...lookup, subject: 'someone' }, 404)
console.log('management probe, workspace, ownership passed')
for (const tenantId of ['payment', 'insurance']) {
  const input = {
    tenantId,
    consumerRuntimeId:
      tenantId === 'payment' ? '11111111-1111-4111-8111-111111111111' : 'insurance-worker',
    subject: 'developer',
    publicationId: 'impact-analysis',
    providerTenantId: 'knowledge',
    contractVersion: 'v1',
    environment: 'uat',
    message: 'fixture',
    operationId: randomBytes(32).toString('hex')
  }
  await post('invoke', { ...input, subject: 'viewer' }, 403)
  const accepted = await post('invoke', input, 202)
  assert.ok(accepted.runId && accepted.correlationId)
  await post('invoke', { ...input, message: 'changed' }, 409)
  for (let n = 0; n < 20; n++) {
    await delay(150)
    const replay = await post('invoke', input, 202)
    assert.equal(replay.runId, accepted.runId)
    assert.equal(replay.correlationId, accepted.correlationId)
    if (replay.status === 'completed') break
    assert.equal(replay.status, 'accepted')
    if (n === 19) assert.fail('dispatch timeout')
  }
  console.log(tenantId, 'delegated acceptance, completion, conflict, replay passed')
}
