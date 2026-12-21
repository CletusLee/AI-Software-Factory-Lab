// AgentOS uses ERROR for failed runs. Unknown outcomes must keep the lease.
export function terminalStatus(value) {
  const status = String(value).toLowerCase()
  if (status === 'error') return 'failed'
  return ['completed', 'failed', 'cancelled'].includes(status) ? status : undefined
}

export function observeRun(upstream, notify) {
  const stream = upstream.headers['content-type']?.startsWith('text/event-stream')
  let buffer = '',
    runId
  upstream.setEncoding('utf8')
  function processRecord(record) {
    let value
    try {
      value = JSON.parse(record)
    } catch {
      return
    }
    if (!value?.run_id || (runId && value.run_id !== runId)) return
    const terminal = terminalStatus(value.status)
    if (runId && !terminal) return
    const status = terminal ?? 'pending'
    runId = value.run_id
    notify(runId, status)
  }
  upstream.on('data', (chunk) => {
    if (buffer === null) return
    buffer += chunk
    if (buffer.length > 1024 * 1024) {
      buffer = null
      return
    }
    if (stream) {
      const lines = buffer.split('\n')
      buffer = lines.pop()
      for (const line of lines) if (line.startsWith('data:')) processRecord(line.slice(5))
    }
  })
  upstream.on('end', () => {
    if (!stream && buffer) processRecord(buffer)
  })
}
