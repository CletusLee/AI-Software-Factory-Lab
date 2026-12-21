import { terminalStatus } from './status.mjs'
import { randomUUID } from 'node:crypto'
import { pool, policy, registry, token, digest, host } from './fixture.mjs'

export async function initDispatch() {
  await pool.query(`CREATE TABLE IF NOT EXISTS gw_dispatch(
    operation text PRIMARY KEY, fingerprint text NOT NULL, receipt uuid NOT NULL UNIQUE,
    correlation uuid NOT NULL, state text NOT NULL, provider_run text, created_at timestamptz DEFAULT now())`)
}

export async function reconcile({ claims, status, runId }) {
  const terminal = terminalStatus(status)
  if (!claims.operationId || !terminal) return
  await pool.query(
    `UPDATE gw_dispatch SET state=$1,provider_run=$2
    WHERE operation=$3 AND correlation::text=$4 AND state IN ('accepted','unknown')`,
    [terminal, runId, claims.operationId, claims.correlationId]
  )
}

function requireValue(ok, status = 403) {
  if (!ok) throw Object.assign(Error('dispatch_denied'), { status, code: 'dispatch_denied' })
}

// Called only after mTLS client authentication and the UI server's session/RBAC checks.
export async function accept(input) {
  const {
    tenantId,
    consumerRuntimeId,
    subject,
    publicationId,
    operationId,
    message,
    providerTenantId,
    contractVersion,
    environment
  } = input
  requireValue(
    typeof message === 'string' &&
      message.trim() &&
      Buffer.byteLength(message) <= 65536 &&
      /^[a-f0-9]{64}$/.test(operationId),
    400
  )
  const s = await registry()
  const source = s.runtimes.find((r) => r.runtimeId === consumerRuntimeId)
  const dest = s.runtimes.find((r) => r.host === host)
  requireValue(
    source &&
      dest &&
      source.tenantId === tenantId &&
      source.environment === environment &&
      dest.environment === environment &&
      dest.tenantId === providerTenantId &&
      tenantId !== providerTenantId
  )
  const w = s.workloads.find((w) => w.runtimeId === consumerRuntimeId && !w.autonomous)
  const pubs = s.publications.filter(
    (p) =>
      p.runtimeId === dest.runtimeId &&
      p.publicationId === publicationId &&
      p.contractVersion === contractVersion
  )
  requireValue(w && pubs.length === 1)
  const pub = pubs[0]
  const path = '/' + pub.kind + 's/' + pub.componentId + '/runs'
  const fingerprint = digest(
    JSON.stringify([
      tenantId,
      consumerRuntimeId,
      subject,
      providerTenantId,
      publicationId,
      environment,
      contractVersion,
      message
    ])
  )
  const correlationId = randomUUID()
  const proof = {
    workloadId: w.workloadId,
    subject,
    publicationId,
    providerTenantId,
    contractVersion,
    correlationId,
    operationId
  }
  const request = {
    host,
    path,
    method: 'POST',
    operationId,
    authorization: 'Bearer ' + token(w.workloadId),
    correlationId,
    context: await policy.context(proof)
  }
  const { created, row, claims } = await policy.admit(
    { ...request, inputDigest: fingerprint },
    async (db) => {
      // A concurrent INSERT waits for admission to commit or roll back.
      const insert = await db.query(
        `INSERT INTO gw_dispatch(operation,fingerprint,receipt,correlation,state)
         VALUES ($1,$2,$3,$4,'accepted') ON CONFLICT(operation) DO NOTHING RETURNING *`,
        [operationId, fingerprint, randomUUID(), correlationId]
      )
      if (insert.rowCount) return { created: true, row: insert.rows[0] }
      const existing = (
        await db.query('SELECT * FROM gw_dispatch WHERE operation=$1', [operationId])
      ).rows[0]
      requireValue(existing && existing.fingerprint === fingerprint, 409)
      return { created: false, row: existing }
    }
  )
  const receipt = { runId: row.receipt, correlationId: row.correlation, status: row.state }
  if (!created) return receipt
  // Never replay an uncertain POST. A crash requires operator reconciliation.
  setImmediate(async () => {
    let state = 'unknown',
      run = null
    try {
      const context = await policy.context(proof)
      const response = await fetch('https://' + host + ':9443' + path, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
        headers: {
          Authorization: request.authorization,
          'X-Execution-Context': context,
          'X-Operation-Id': operationId
        },
        body: new URLSearchParams({ message, stream: 'false' })
      })
      if ([401, 403, 404].includes(response.status)) state = 'denied'
      if (response.status === 200) {
        const value = await response.json()
        run = value.run_id
        const status = terminalStatus(value.status)
        if (run && status) {
          await policy.finish({ claims, runId: run, status })
          state = status
        }
      }
    } catch {
      /* an unknown outcome is never a terminal report */
    }
    await pool
      .query(
        `WITH changed AS (
           UPDATE gw_dispatch SET state=$2,provider_run=$3
           WHERE operation=$1 AND correlation=$4 AND state='accepted' RETURNING operation
         )
         UPDATE gw_lease SET terminal='denied'
         WHERE operation IN (SELECT operation FROM changed) AND workload=$5 AND digest=$6
           AND $2='denied' AND terminal IS NULL`,
        [operationId, state, run, correlationId, w.workloadId, fingerprint]
      )
      .catch(() => console.error('dispatch_pending', correlationId))
  })
  return receipt
}
