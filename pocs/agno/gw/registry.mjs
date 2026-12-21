// Operator CLI. Pipe ONLY an approved, applied projection over stdin.
// Never accept token material, caller-supplied host changes, or a different data plane.
import { policy, pool, registry, token, digest, host } from './fixture.mjs'
import { json } from 'node:stream/consumers'

try {
  const current = await registry()
  if (process.argv[2] === 'show') {
    for (const w of current.workloads) delete w.tokenHash
    console.log(JSON.stringify(current, null, 2))
  } else if (process.argv[2] === 'apply') {
    const next = await json(process.stdin)
    const provider = next.runtimes.filter((r) => r.host)
    if (
      provider.length !== 1 ||
      provider[0].host !== host ||
      provider[0].runtimeId !== 'knowledge' ||
      provider[0].tenantId !== 'knowledge' ||
      provider[0].environment !== 'uat' ||
      !Number.isSafeInteger(next.expiresAt) ||
      next.expiresAt <= Date.now() / 1000 ||
      next.revision !== Number(current.revision) + 1
    )
      throw Error('unexpected target or revision')
    for (const w of next.workloads) {
      if (
        !['payment', 'insurance', 'worker', 'insurance-worker'].includes(w.workloadId) ||
        w.autonomous !== ['payment', 'insurance'].includes(w.workloadId) ||
        'tokenHash' in w ||
        next.runtimes.find((r) => r.runtimeId === w.runtimeId)?.tenantId !==
          (w.workloadId.startsWith('insurance') ? 'insurance' : 'payment')
      )
        throw Error('unexpected workload')
      w.tokenHash = digest(token(w.workloadId))
    }
    await policy.replace(next)
    console.log('Applied revision', next.revision)
  } else throw Error('expected show or apply')
} catch {
  console.error('Registry command rejected')
  process.exitCode = 1
} finally {
  await pool.end()
}
