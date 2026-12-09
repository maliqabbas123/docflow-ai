const route = '/api/extract'
const maxBytes = 4096
const encoder = new TextEncoder()

function error(status, code, message) {
  return Response.json({ code, message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

function backendUnavailable() {
  return error(503, 'backend_unavailable', 'The live extraction service is unavailable. Sample mode is available.')
}

function logProxy(stage, outcome, upstreamStatus = null) {
  // Keep request data, response content, and exception details out of logs.
  const details = { stage, outcome, upstreamStatus }
  if (outcome === 'forwarded' && upstreamStatus < 400) console.info('docflow_live_proxy', details)
  else console.warn('docflow_live_proxy', details)
}

function hex(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function httpsOrigin(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.origin === value
  } catch {
    return false
  }
}

async function readBody(body) {
  if (!body) return new Uint8Array()
  const reader = body.getReader()
  const data = new Uint8Array(maxBytes)
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return data.subarray(0, size)
      if (size + value.length > maxBytes) {
        await reader.cancel()
        return null
      }
      data.set(value, size)
      size += value.length
    }
  } finally {
    reader.releaseLock()
  }
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return error(405, 'invalid_method', 'Use POST for live extraction.')
  const { EDGE_LIVE_ENABLED, FRONTEND_ORIGIN, BACKEND_API_ORIGIN, EDGE_ORIGIN_SECRET } = env
  if (EDGE_LIVE_ENABLED !== 'true' || !httpsOrigin(FRONTEND_ORIGIN) || !httpsOrigin(BACKEND_API_ORIGIN)
      || !EDGE_ORIGIN_SECRET || encoder.encode(EDGE_ORIGIN_SECRET).length < 32) {
    return error(503, 'public_live_disabled', 'Public live extraction is currently disabled. Sample mode is available.')
  }
  const visitor = request.headers.get('CF-Connecting-IP')
  // Worker subrequests can alter the effective Cloudflare visitor IP.
  if (new URL(request.url).origin !== FRONTEND_ORIGIN || request.headers.get('Origin') !== FRONTEND_ORIGIN
      || request.headers.has('CF-Worker') || !visitor || !/^[0-9A-Fa-f:.]{1,45}$/.test(visitor)) {
    return error(403, 'unverified_ingress', 'Use the official DocFlow workspace for live extraction.')
  }
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return error(400, 'invalid_request', 'Send a JSON extraction request.')
  }
  let stage = 'read_request'
  let upstreamStatus = null
  let signal
  try {
    const body = await readBody(request.body)
    if (!body) return error(413, 'request_too_large', 'The extraction request is too large.')
    stage = 'sign_request'
    const timestamp = String(Math.floor(Date.now() / 1000))
    const digest = hex(await crypto.subtle.digest('SHA-256', body))
    const payload = ['docflow-v1', 'POST', route, FRONTEND_ORIGIN, timestamp, visitor, digest].join('\n')
    const key = await crypto.subtle.importKey(
      'raw', encoder.encode(EDGE_ORIGIN_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
    )
    const signature = hex(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)))
    stage = 'fetch_upstream'
    signal = AbortSignal.timeout(70_000)
    const result = await fetch(BACKEND_API_ORIGIN + route, {
      method: 'POST', body, redirect: 'manual', signal,
      headers: {
        'Content-Type': 'application/json', Origin: FRONTEND_ORIGIN,
        'X-Docflow-Edge-Ip': visitor, 'X-Docflow-Edge-Time': timestamp, 'X-Docflow-Edge-Signature': signature,
      },
    })
    stage = 'upstream_response'
    upstreamStatus = result.status
    if (upstreamStatus >= 300 && upstreamStatus < 400) {
      logProxy(stage, 'redirect_rejected', upstreamStatus)
      void result.body?.cancel().catch(() => {})
      return backendUnavailable()
    }
    if (!result.headers.get('Content-Type')?.startsWith('application/json')) {
      logProxy(stage, 'unexpected_content_type', upstreamStatus)
      void result.body?.cancel().catch(() => {})
      return backendUnavailable()
    }
    const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    const retry = result.headers.get('Retry-After')
    if (retry) headers.set('Retry-After', retry)
    const response = new Response(result.body, { status: upstreamStatus, headers })
    logProxy(stage, 'forwarded', upstreamStatus)
    return response
  } catch {
    logProxy(stage, stage === 'fetch_upstream' && signal?.aborted ? 'timeout' : 'exception', upstreamStatus)
    return backendUnavailable()
  }
}
