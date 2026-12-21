import { terminalStatus } from './status.mjs'
// Internal Control Plane API. Only authorize() receives untrusted gateway input.
// Other methods must be called by authenticated CP adapters, never mapped to generic HTTP endpoints.
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomUUID,
  sign,
  verify
} from 'node:crypto'
import { readFileSync } from 'node:fs'

const schema = readFileSync(new URL('./policy.sql', import.meta.url), 'utf8')
const now = () => Math.floor(Date.now() / 1000)
const hash = (value) => createHash('sha256').update(value).digest('hex')
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const valid = (value) =>
  typeof value === 'string' && /^[a-zA-Z0-9_-][a-zA-Z0-9_.:-]{0,159}$/.test(value)
const live = (row, at) =>
  !row.disabled &&
  (row.expiresAt === undefined || (Number.isSafeInteger(row.expiresAt) && row.expiresAt > at))
const permits = (row, action) => Array.isArray(row.actions) && row.actions.includes(action)
const same = (a, b, fields) => fields.every((field) => a[field] === b[field])
const target = ['providerTenantId', 'publicationId', 'contractVersion']
function check(value, status = 403, code = 'denied') {
  if (!value) throw Object.assign(new Error(code), { status, code })
}
function one(rows, ...error) {
  check(rows.length === 1, ...error)
  return rows[0]
}

export function parseTarget(method, path) {
  const match =
    /^\/(agents|teams|workflows)\/([a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127})(\/runs(?:\/([a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127})(\/cancel)?)?)?$/.exec(
      path
    )
  check(match, 400, 'invalid_path')
  const [, componentKind, componentId, runs, runId, cancel] = match
  check(method === (cancel || (runs && !runId) ? 'POST' : 'GET'), 400, 'invalid_method')
  return {
    componentKind,
    componentId,
    runId,
    action: cancel ? 'run.cancel' : runId ? 'run.read' : runs ? 'invoke' : 'metadata'
  }
}

function identity(snapshot, workload, at) {
  check(live(workload, at) && Number.isSafeInteger(workload.expiresAt), 401, 'invalid_workload')
  const source = one(snapshot.runtimes.filter((r) => r.runtimeId === workload.runtimeId))
  check(live(source, at))
  return source
}

function ownerKey(c) {
  return hash(
    JSON.stringify([
      c.aud,
      c.environment,
      c.consumerTenantId,
      c.consumerRuntimeId,
      c.workloadId,
      c.sub,
      c.providerTenantId,
      c.publicationId,
      c.contractVersion,
      c.componentKind,
      c.componentId,
      c.parentRunId,
      c.workflowId,
      c.stepId
    ])
  )
}

// Only trusted registry configuration can bind a Gateway step to the UI database.
// Recheck the committed version at authorization, even after a successful reservation.
function validBinding(binding) {
  return (
    binding &&
    typeof binding.schema === 'string' &&
    /^[a-z_][a-z0-9_]{0,62}$/.test(binding.schema) &&
    valid(binding.providerRuntimeId)
  )
}

async function appliedSubscription(db, grant, pub) {
  check(grant.scope === 'step' && validBinding(grant.versioned))
  const { schema, providerRuntimeId } = grant.versioned
  const result = await db.query(
    `SELECT g.id, g.revision, g.max_concurrent_runs, g.timeout_seconds,
            floor(extract(epoch FROM g.expires_at)) AS expiry, v.change_id
       FROM "${schema}".cp_service_subscriptions g
       JOIN "${schema}".cp_shared_services p ON p.provider_tenant_id=g.provider_tenant_id
        AND p.environment=g.environment AND p.id=g.publication_id AND p.contract_version=g.contract_version
       JOIN "${schema}".cp_config_revisions v ON v.kind='ServiceSubscription'
        AND v.tenant_id=g.consumer_tenant_id AND v.environment=g.environment
        AND v.resource_id=g.id AND v.revision=g.revision
       JOIN "${schema}".cp_config_changes c ON c.id=v.change_id AND c.status='applied'
       JOIN "${schema}".cp_runtimes src ON src.id=g.consumer_runtime_id
        AND src.tenant_id=g.consumer_tenant_id AND src.environment=g.environment AND src.enabled
       JOIN "${schema}".cp_runtimes dest ON dest.id=p.runtime_id
        AND dest.tenant_id=p.provider_tenant_id AND dest.environment=p.environment AND dest.enabled
       JOIN "${schema}".cp_tenants a ON a.id=g.consumer_tenant_id AND a.status='active'
       JOIN "${schema}".cp_tenants b ON b.id=p.provider_tenant_id AND b.status='active'
      WHERE g.consumer_tenant_id=$1 AND g.environment=$2 AND g.provider_tenant_id=$3
        AND g.publication_id=$4 AND g.contract_version=$5 AND g.consumer_runtime_id::text=$6
        AND g.workflow_id=$7 AND g.step_id=$8 AND p.runtime_id::text=$9
        AND p.component_kind=$10 AND p.component_id=$11
        AND g.status='active' AND g.applied_commit='versioned' AND g.expires_at>now()
        AND g.actions=ARRAY['invoke'] AND p.status='active' AND p.visibility='listed'
        AND g.consumer_tenant_id=ANY(p.allowed_tenant_ids)
        AND NOT EXISTS (SELECT 1 FROM "${schema}".cp_config_suspensions x
          WHERE x.active AND x.environment=g.environment AND (
            (x.target_kind='ServiceSubscription' AND x.target_id=g.id AND x.tenant_id=g.consumer_tenant_id)
            OR (x.target_kind='Runtime' AND x.target_id IN (src.id::text,dest.id::text))))
      FOR SHARE OF g,p,src,dest,a,b`,
    [
      grant.consumerTenantId,
      grant.environment.toUpperCase(),
      grant.providerTenantId,
      grant.publicationId,
      grant.contractVersion,
      grant.consumerRuntimeId,
      grant.workflowId,
      grant.stepId,
      providerRuntimeId,
      pub.kind,
      pub.componentId
    ]
  )
  return one(result.rows)
}

function validateSnapshot(s) {
  const unique = (rows, key) =>
    check(
      Array.isArray(rows) &&
        rows.every((row) => valid(row[key])) &&
        new Set(rows.map((row) => row[key])).size === rows.length,
      400,
      'invalid_registry'
    )
  check(Number.isSafeInteger(s.revision) && s.revision > 0, 400, 'invalid_revision')
  check(
    [s.runtimes, s.workloads, s.users, s.publications, s.subscriptions, s.parents ?? []].every(
      Array.isArray
    ),
    400,
    'invalid_registry'
  )
  const entries = [
    s,
    ...s.runtimes,
    ...s.workloads,
    ...s.users,
    ...s.publications,
    ...s.subscriptions,
    ...(s.parents ?? [])
  ]
  for (const row of entries) {
    check(
      row &&
        typeof row === 'object' &&
        !Array.isArray(row) &&
        (row.disabled === undefined || typeof row.disabled === 'boolean') &&
        (row.expiresAt === undefined || Number.isSafeInteger(row.expiresAt)),
      400,
      'invalid_registry'
    )
  }
  const actions = new Set(['metadata', 'invoke', 'run.read', 'run.cancel'])
  for (const row of [...s.users, ...s.workloads, ...s.subscriptions]) {
    check(
      Array.isArray(row.actions) && row.actions.every((a) => actions.has(a)),
      400,
      'invalid_actions'
    )
  }
  const distinct = (rows, fields) => {
    const keys = rows.map((row) => JSON.stringify(fields.map((field) => row[field])))
    check(new Set(keys).size === rows.length, 400, 'invalid_registry')
  }
  distinct(s.users, ['tenantId', 'subject'])
  distinct(s.publications, ['runtimeId', 'publicationId', 'contractVersion'])
  distinct(s.publications, ['runtimeId', 'kind', 'componentId'])
  unique(s.runtimes, 'runtimeId')
  unique(
    s.runtimes.filter((r) => r.host),
    'host'
  )
  unique(s.workloads, 'workloadId')
  unique(s.workloads, 'tokenHash')
  unique(s.workloads, 'runtimeId')
  for (const r of s.runtimes)
    check(
      valid(r.tenantId) && valid(r.environment) && (!r.host || /^[a-z0-9.-]+$/.test(r.host)),
      400,
      'invalid_runtime'
    )
  for (const w of s.workloads)
    check(
      /^[0-9a-f]{64}$/.test(w.tokenHash) &&
        typeof w.autonomous === 'boolean' &&
        Number.isSafeInteger(w.expiresAt) &&
        s.runtimes.some((r) => r.runtimeId === w.runtimeId),
      400,
      'invalid_identity'
    )
  for (const u of s.users) check(valid(u.subject) && valid(u.tenantId), 400, 'invalid_user')
  const scopes = new Map()
  const at = now()
  const active = s.subscriptions.filter((g) => live(g, at))
  const fields = [...target, 'consumerTenantId', 'environment']
  for (const g of active) {
    const key = JSON.stringify(fields.map((field) => g[field]))
    check(!scopes.has(key) || scopes.get(key) === g.scope, 400, 'invalid_scope')
    scopes.set(key, g.scope)
  }
  distinct(
    active.filter((g) => g.scope === 'tenant'),
    fields
  )
  distinct(
    active.filter((g) => g.scope === 'step'),
    [...fields, 'consumerRuntimeId', 'workflowId', 'stepId']
  )
  for (const g of s.subscriptions) {
    check(
      ['tenant', 'step'].includes(g.scope) &&
        [...target, 'consumerTenantId', 'environment'].every((k) => valid(g[k])) &&
        Number.isSafeInteger(g.expiresAt) &&
        (g.maxConcurrent === undefined ||
          (Number.isSafeInteger(g.maxConcurrent) && g.maxConcurrent > 0)),
      400,
      'invalid_grant'
    )
    if (g.versioned !== undefined)
      check(g.scope === 'step' && validBinding(g.versioned), 400, 'invalid_binding')
    if (g.scope === 'step')
      check([g.consumerRuntimeId, g.workflowId, g.stepId].every(valid), 400, 'invalid_step')
    else check(g.workflowId === undefined && g.stepId === undefined, 400, 'invalid_scope')
  }
  for (const p of s.publications)
    check(
      valid(p.runtimeId) &&
        valid(p.publicationId) &&
        valid(p.componentId) &&
        valid(p.contractVersion) &&
        ['agent', 'team', 'workflow'].includes(p.kind) &&
        (p.isolation === 'stateless' ||
          (p.isolation === 'dedicated' && valid(p.dedicatedTenantId))),
      400,
      'invalid_publication'
    )
  for (const p of s.publications.filter((p) => p.isolation === 'dedicated')) {
    check(
      s.publications.every(
        (q) =>
          q.runtimeId !== p.runtimeId ||
          (q.dedicatedTenantId === p.dedicatedTenantId && q.isolation === 'dedicated')
      ),
      400,
      'mixed_runtime'
    )
  }
}

export function createPolicy({ pool, privateKey, kid = 'gw-1', issuer = 'agno-control-plane' }) {
  const key = privateKey?.type === 'private' ? privateKey : createPrivateKey(privateKey)
  check(
    key.asymmetricKeyType === 'rsa' && key.asymmetricKeyDetails.modulusLength >= 2048,
    503,
    'invalid_key'
  )
  const publicKey = createPublicKey(key)
  const header = encode({ alg: 'RS256', typ: 'JWT', kid })
  function issue(payload, expires) {
    const iat = now(),
      exp = Math.min(iat + 30, expires)
    check(Number.isSafeInteger(exp) && exp > iat)
    const claims = { ...payload, iss: issuer, iat, exp, jti: randomUUID() }
    const data = header + '.' + encode(claims)
    return {
      claims,
      token: data + '.' + sign('RSA-SHA256', Buffer.from(data), key).toString('base64url')
    }
  }

  function unpack(context, at) {
    try {
      const parts = context.split('.')
      check(
        parts.length === 3 &&
          parts[0] === header &&
          Buffer.from(parts[2], 'base64url').toString('base64url') === parts[2] &&
          verify(
            'RSA-SHA256',
            Buffer.from(parts[0] + '.' + parts[1]),
            publicKey,
            Buffer.from(parts[2], 'base64url')
          )
      )
      const c = JSON.parse(Buffer.from(parts[1], 'base64url'))
      check(
        c.iss === issuer &&
          c.aud === 'urn:agno:execution-context' &&
          c.action === 'delegate' &&
          c.iat <= at &&
          at < c.exp &&
          c.exp - c.iat <= 30
      )
      return c
    } catch {
      check(false, 401, 'invalid_context')
    }
  }

  async function transaction(fn) {
    const db = await pool.connect()
    try {
      await db.query('BEGIN')
      const result = await fn(db)
      await db.query('COMMIT')
      return result
    } catch (error) {
      await db.query('ROLLBACK')
      throw error
    } finally {
      db.release()
    }
  }

  // Only the validated, applied projection is published. Replays cannot restore revoked access.
  async function replace(snapshot) {
    validateSnapshot(snapshot)
    const result = await pool.query(
      'INSERT INTO gw_policy(revision,snapshot) VALUES ($1,$2) ON CONFLICT(singleton) DO UPDATE ' +
        'SET revision=excluded.revision,snapshot=excluded.snapshot WHERE gw_policy.revision < excluded.revision',
      [snapshot.revision, snapshot]
    )
    check(result.rowCount, 409, 'stale_revision')
  }
  async function read(db) {
    const s = (await db.query('SELECT snapshot FROM gw_policy FOR SHARE')).rows[0]?.snapshot
    check(s && live(s, now()), 503, 'policy_unavailable')
    return s
  }

  async function context({
    workloadId,
    subject,
    publicationId,
    providerTenantId,
    contractVersion,
    parentRunId,
    expiresAt = Infinity,
    operationId,
    correlationId
  }) {
    const s = await read(pool)
    const w = one(s.workloads.filter((w) => w.workloadId === workloadId))
    const source = identity(s, w, now())
    check(!w.autonomous && [subject, providerTenantId, publicationId, contractVersion].every(valid))
    check(
      [operationId, correlationId, parentRunId].every(
        (field) => field === undefined || valid(field)
      )
    )
    return issue(
      {
        action: 'delegate',
        aud: 'urn:agno:execution-context',
        sub: subject,
        workloadId,
        consumerRuntimeId: w.runtimeId,
        consumerTenantId: source.tenantId,
        environment: source.environment,
        publicationId,
        providerTenantId,
        contractVersion,
        parentRunId,
        operationId,
        correlationId
      },
      Math.min(w.expiresAt, expiresAt)
    ).token
  }
  async function decide(db, s, input, event, mode) {
    const { authorization, context, method, path, host, operationId } = input
    const at = now()
    const route = parseTarget(method, path)
    const { componentKind, componentId, action } = route
    event.action = action
    check(typeof host === 'string' && /^[a-z0-9.-]+$/.test(host), 400, 'invalid_host')
    check(
      typeof authorization === 'string' && /^Bearer [A-Za-z0-9._~+\/-]+=*$/.test(authorization),
      401,
      'invalid_workload'
    )
    const digest = hash(authorization.slice(7))
    const w = one(
      s.workloads.filter((w) => w.tokenHash === digest),
      401,
      'invalid_workload'
    )
    const source = identity(s, w, at)
    const dest = one(s.runtimes.filter((r) => r.host === host))
    const consumerTenantId = source.tenantId,
      providerTenantId = dest.tenantId
    const { environment } = source
    const { workloadId } = w
    Object.assign(event, {
      workloadId,
      consumerTenantId,
      providerTenantId,
      environment,
      runtimeId: dest.runtimeId,
      componentKind,
      componentId
    })
    check(permits(w, action) && environment === dest.environment && live(dest, at))
    const lifetimes = [s, w, source, dest]
    const proof = context === undefined ? null : unpack(context, at)
    check(w.autonomous ? !proof : proof)
    const sub = proof ? proof.sub : 'service:' + workloadId
    event.principalHash = hash(sub)
    if (proof) {
      if (proof.operationId !== undefined) check(proof.operationId === operationId)
      if (valid(proof.correlationId)) event.correlationId = proof.correlationId
      check(
        proof.workloadId === workloadId &&
          proof.consumerRuntimeId === source.runtimeId &&
          proof.environment === environment &&
          proof.consumerTenantId === consumerTenantId &&
          proof.providerTenantId === providerTenantId
      )
      const user = one(s.users.filter((u) => u.subject === sub && u.tenantId === consumerTenantId))
      check(live(user, at) && permits(user, action))
      lifetimes.push(user, { expiresAt: proof.exp })
    }
    const pub = one(
      s.publications.filter(
        (p) =>
          p.runtimeId === dest.runtimeId &&
          p.kind + 's' === componentKind &&
          p.componentId === componentId &&
          (!proof || same(p, proof, ['publicationId', 'contractVersion']))
      )
    )
    check(
      s.publications.filter(
        (p) => p.runtimeId === dest.runtimeId && same(p, pub, ['publicationId', 'contractVersion'])
      ).length === 1
    )
    check(
      live(pub, at) && (pub.isolation === 'stateless' || pub.dedicatedTenantId === consumerTenantId)
    )
    lifetimes.push(pub)
    const { publicationId, contractVersion } = pub
    Object.assign(event, { publicationId, contractVersion })
    const claims = {
      ...route,
      sub,
      aud: dest.runtimeId,
      environment,
      consumerTenantId,
      providerTenantId,
      workloadId,
      consumerRuntimeId: source.runtimeId,
      publicationId,
      contractVersion,
      method,
      path,
      policyRevision: s.revision,
      correlationId: event.correlationId,
      sideEffects: !!pub.sideEffects
    }
    let limit, bucket
    if (consumerTenantId !== providerTenantId) {
      const grants = s.subscriptions.filter(
        (g) =>
          same(g, claims, target) &&
          g.consumerTenantId === consumerTenantId &&
          g.environment === environment &&
          live(g, at)
      )
      check(grants.length && grants.every((g) => g.scope === grants[0].scope))
      let grant
      if (grants[0].scope === 'step') {
        check(proof)
        let step
        if (mode === 'preflight') {
          step = input.step
        } else {
          check(valid(proof.parentRunId))
          const parent = one((s.parents ?? []).filter((p) => p.parentRunId === proof.parentRunId))
          check(
            parent.active === true &&
              live(parent, at) &&
              parent.subject === sub &&
              parent.workloadId === workloadId
          )
          step = parent
          lifetimes.push(parent)
          claims.parentRunId = event.parentRunId = parent.parentRunId
        }
        check(step && valid(step.workflowId) && valid(step.stepId))
        grant = one(
          grants.filter(
            (g) =>
              g.consumerRuntimeId === source.runtimeId && same(g, step, ['workflowId', 'stepId'])
          )
        )
        claims.workflowId = step.workflowId
        claims.stepId = step.stepId
      } else {
        check(grants[0].scope === 'tenant' && !proof?.parentRunId)
        grant = one(grants)
      }
      check(
        permits(grant, action) &&
          Number.isSafeInteger(grant.expiresAt) &&
          (!grant.consumerRuntimeId || grant.consumerRuntimeId === source.runtimeId)
      )
      lifetimes.push(grant)
      limit = grant.maxConcurrent
      if (grant.versioned !== undefined) {
        check(action === 'invoke')
        const row = await appliedSubscription(db, grant, pub)
        claims.subscriptionId = event.subscriptionId = row.id
        claims.subscriptionRevision = event.subscriptionRevision = row.revision
        claims.changeId = event.changeId = row.change_id
        claims.timeoutSeconds = row.timeout_seconds
        lifetimes.push({ expiresAt: Number(row.expiry) })
        limit = Math.min(limit ?? Infinity, row.max_concurrent_runs)
      }
      if (limit !== undefined) {
        check(Number.isSafeInteger(limit) && limit > 0)
        bucket = hash(
          JSON.stringify([
            consumerTenantId,
            environment,
            providerTenantId,
            publicationId,
            contractVersion
          ])
        )
      }
    } else check(!proof?.parentRunId)
    if (operationId !== undefined) {
      check(valid(operationId), 400, 'invalid_operation')
      claims.operationId = operationId
    }
    if (action === 'invoke' && (limit || pub.sideEffects) && mode !== 'preflight')
      check(operationId)
    const expires = Math.min(...lifetimes.map((row) => row.expiresAt ?? Infinity))
    return { claims, expires, limit, bucket }
  }

  async function quota(db, { claims: c, limit, bucket }, mode, inputDigest) {
    check(limit && c.action === 'invoke')
    const keys = [c.workloadId, c.operationId]
    // Serialize admission per subscription. Unknown and overdue runs continue to count.
    if (mode === 'reserve') {
      check(
        typeof inputDigest === 'string' && /^[0-9a-f]{64}$/.test(inputDigest),
        400,
        'invalid_digest'
      )
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [bucket])
    }
    const existing = (
      await db.query('SELECT * FROM gw_lease WHERE workload=$1 AND operation=$2 FOR SHARE', keys)
    ).rows[0]
    const owner = ownerKey(c)
    if (existing) {
      check(
        existing.owner_key === owner &&
          existing.bucket === bucket &&
          !existing.terminal &&
          (mode !== 'reserve' || existing.digest === inputDigest),
        409,
        'operation_conflict'
      )
      if (mode === 'authorize') {
        check(new Date(existing.renew_by).getTime() > Date.now(), 403, 'reconcile_required')
      } else {
        await db.query(
          "UPDATE gw_lease SET renew_by=now()+interval '2 minutes' WHERE workload=$1 AND operation=$2",
          keys
        )
      }
      return
    }
    check(mode === 'reserve')
    const pending = await db.query(
      'SELECT count(*) AS n FROM gw_lease WHERE bucket=$1 AND terminal IS NULL',
      [bucket]
    )
    check(Number(pending.rows[0].n) < limit, 429, 'quota_exhausted')
    await db.query(
      'INSERT INTO gw_lease(workload,operation,bucket,owner_key,digest,renew_by) ' +
        "VALUES ($1,$2,$3,$4,$5,now()+interval '2 minutes')",
      [...keys, bucket, owner, inputDigest]
    )
  }

  async function audit(db, event, outcome) {
    await db.query('INSERT INTO gw_audit(correlation_id,event) VALUES ($1,$2)', [
      event.correlationId,
      { ...event, outcome }
    ])
  }
  async function audited(mode, input, fn) {
    const event = {
      mode,
      correlationId: valid(input.correlationId) ? input.correlationId : randomUUID()
    }
    try {
      return await transaction(async (db) => {
        const s = await read(db)
        event.revision = s.revision
        const result = await fn(db, s, event)
        await audit(db, event, 'allow')
        return result
      })
    } catch (err) {
      const reason = err.status ? err.code : 'policy_unavailable'
      await audit(pool, event, reason).catch(() => {})
      throw Object.assign(new Error(reason), {
        status: err.status || 503,
        code: reason,
        correlationId: event.correlationId
      })
    }
  }

  // Claim the receipt and its quota in one transaction against the same locked snapshot.
  function admit(input, claimReceipt) {
    return audited('dispatch', input, async (db, s, event) => {
      const decision = await decide(db, s, input, event, 'dispatch')
      check(decision.claims.action === 'invoke' && decision.claims.operationId)
      const receipt = await claimReceipt(db)
      if (receipt.created && decision.limit) {
        await quota(db, decision, 'reserve', input.inputDigest)
      }
      return { ...receipt, claims: decision.claims }
    })
  }

  function evaluate(input, mode) {
    return audited(mode, input, async (db, s, event) => {
      const decision = await decide(db, s, input, event, mode)
      const { claims: c, limit, expires } = decision
      if (mode === 'reserve' || (limit && c.action === 'invoke')) {
        await quota(db, decision, mode, input.inputDigest)
        if (mode === 'reserve')
          return { operationId: c.operationId, correlationId: event.correlationId }
      }
      if (c.runId) {
        const row = (
          await db.query('SELECT owner_key FROM gw_run WHERE runtime=$1 AND run_id=$2', [
            c.aud,
            c.runId
          ])
        ).rows[0]
        check(row?.owner_key === ownerKey(c))
        event.runId = c.runId
      }
      return issue(c, expires)
    })
  }
  // Trusted executor reports only. A disconnect, HTTP 202 or an unknown outcome is not terminal.
  async function finish({ claims: c, status, runId }) {
    check(c.action === 'invoke' && valid(runId))
    return transaction(async (db) => {
      const owner = ownerKey(c)
      const row = await db.query(
        'INSERT INTO gw_run(runtime,run_id,owner_key,correlation_id,revision) ' +
          'VALUES ($1,$2,$3,$4,$5) ON CONFLICT(runtime,run_id) DO UPDATE SET owner_key=excluded.owner_key ' +
          'WHERE gw_run.owner_key=excluded.owner_key',
        [c.aud, runId, owner, c.correlationId, c.policyRevision]
      )
      check(row.rowCount, 409, 'run_conflict')
      const terminal = terminalStatus(status)
      if (c.operationId && terminal) {
        await db.query(
          'UPDATE gw_lease SET terminal=$1 WHERE workload=$2 AND operation=$3 AND owner_key=$4 AND terminal IS NULL',
          [terminal, c.workloadId, c.operationId, owner]
        )
      }
      await audit(
        db,
        {
          mode: 'report',
          correlationId: c.correlationId,
          runId,
          parentRunId: c.parentRunId,
          workloadId: c.workloadId,
          runtimeId: c.aud,
          revision: c.policyRevision
        },
        terminal ?? 'pending'
      )
    })
  }

  function management(input) {
    return audited('management', input, async (db, s, event) => {
      const { runtimeId, action, method, path, subject, tenantId, expiresAt = Infinity } = input
      const dest = one(s.runtimes.filter((r) => r.runtimeId === runtimeId))
      check(live(dest, now()) && valid(subject))
      Object.assign(event, { runtimeId, action, principalHash: hash(subject) })
      const payload = {
        aud: runtimeId,
        sub: subject,
        action,
        method,
        path,
        environment: dest.environment,
        correlationId: event.correlationId,
        policyRevision: s.revision
      }
      if (action === 'probe') {
        check(method === 'GET' && ['/health', '/info', '/config'].includes(path))
      } else {
        check(action === 'workspace' && tenantId === dest.tenantId)
        const route = parseTarget(method, path)
        Object.assign(payload, {
          tenantId,
          providerTenantId: tenantId,
          consumerTenantId: tenantId,
          componentKind: route.componentKind,
          componentId: route.componentId,
          runId: route.runId
        })
      }
      return issue(
        payload,
        Math.min(expiresAt, s.expiresAt ?? Infinity, dest.expiresAt ?? Infinity)
      )
    })
  }

  return {
    init: () => pool.query(schema),
    replace,
    context,
    admit,
    management,
    authorize: (input) => evaluate(input, 'authorize'),
    reserve: (input) => evaluate(input, 'reserve'),
    preflight: (steps) =>
      audited('preflight', {}, async (db, s, event) => {
        check(Array.isArray(steps) && steps.length)
        for (const step of steps)
          check((await decide(db, s, step, event, 'preflight')).claims.action === 'invoke')
        return { canStart: true }
      }),
    finish,
    recordRun: ({ claims, runId }) => finish({ claims, runId })
  }
}
