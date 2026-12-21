import pg from 'pg'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createPolicy } from './policy.mjs'
import { cert } from './tls.mjs'

export const pool = new pg.Pool({
  host: 'db',
  user: 'postgres',
  password: cert('postgres-password'),
  connectionTimeoutMillis: 1500,
  statement_timeout: 1500
})
pool.on('error', () => console.error('store_unavailable'))
export const policy = createPolicy({ pool, privateKey: cert('gw-1.key') })
export const token = (id) => readFileSync('/tokens/' + id, 'utf8').trim()
export const digest = (v) => createHash('sha256').update(v).digest('hex')
export const host = 'knowledge.gw.test'
export const target = { providerTenantId: 'knowledge', contractVersion: 'v1' }
export const registry = async () =>
  (await pool.query('SELECT snapshot FROM gw_policy')).rows[0]?.snapshot

export function demo() {
  const expiresAt = Math.floor(Date.now() / 1000) + 86400
  const actions = ['metadata', 'invoke', 'run.read', 'run.cancel']
  const ids = ['payment', 'insurance', 'worker', 'insurance-worker']
  const runtime = (id) => (id === 'worker' ? '11111111-1111-4111-8111-111111111111' : id)
  const environment = 'uat'
  const publications = [
    ['agent', 'impact-analysis'],
    ['agent', 'regression-test'],
    ['team', 'analysis-team'],
    ['workflow', 'analysis-workflow']
  ].map(([kind, componentId]) => ({
    kind,
    componentId,
    publicationId: componentId,
    runtimeId: 'knowledge',
    contractVersion: 'v1',
    isolation: 'stateless',
    sideEffects: componentId === 'regression-test'
  }))
  return {
    revision: 1,
    expiresAt,
    runtimes: [
      { runtimeId: 'knowledge', tenantId: 'knowledge', environment, host },
      ...ids.map((id) => ({
        runtimeId: runtime(id),
        environment,
        tenantId: id.startsWith('insurance') ? 'insurance' : 'payment'
      }))
    ],
    workloads: ids.map((id) => ({
      runtimeId: runtime(id),
      workloadId: id,
      autonomous: !id.endsWith('worker'),
      actions,
      expiresAt,
      tokenHash: digest(token(id))
    })),
    users: [
      { tenantId: 'payment', subject: '22222222-2222-4222-8222-222222222222', actions },
      { tenantId: 'payment', subject: '33333333-3333-4333-8333-333333333333', actions: [] },
      ...['payment', 'insurance'].flatMap((tenantId) =>
        ['developer', 'viewer', 'admin'].map((subject) => ({
          tenantId,
          subject,
          actions: subject === 'developer' ? actions : []
        }))
      )
    ],
    publications,
    subscriptions: publications.flatMap(({ publicationId }) =>
      (publicationId === 'regression-test' ? ['payment'] : ['payment', 'insurance']).map(
        (consumerTenantId) => ({
          consumerTenantId,
          ...target,
          environment,
          publicationId,
          scope: 'tenant',
          actions,
          expiresAt
        })
      )
    )
  }
}
