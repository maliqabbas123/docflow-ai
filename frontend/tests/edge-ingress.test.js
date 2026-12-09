import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createHash, createHmac } from 'node:crypto'
import { onRequest } from '../functions/api/extract.js'

const origin = 'https://docflow.pages.dev'
const backendOrigin = 'https://docflow.up.railway.app'
const secret = 'mock-edge-secret-longer-than-32-characters'
const body = '{"sampleId":"standard","turnstileToken":"dummy"}'
const env = {
  EDGE_LIVE_ENABLED: 'true', FRONTEND_ORIGIN: origin, BACKEND_API_ORIGIN: backendOrigin, EDGE_ORIGIN_SECRET: secret,
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function request(headers = {}, payload = body) {
  return new Request(origin + '/api/extract', {
    method: 'POST', body: payload,
    headers: {
      'Content-Type': 'application/json', Origin: origin, 'CF-Connecting-IP': '198.51.100.1', ...headers,
    },
  })
}

it('signs only the edge visitor and exact payload while stripping spoofed headers', async () => {
  const forward = vi.fn(async (_url, options) => {
    const headers = new Headers(options.headers)
    const hash = createHash('sha256').update(body).digest('hex')
    const proof = ['docflow-v1', 'POST', '/api/extract', origin, headers.get('X-Docflow-Edge-Time'), '198.51.100.1', hash]
    expect(headers.get('X-Docflow-Edge-Signature')).toBe(createHmac('sha256', secret).update(proof.join('\n')).digest('hex'))
    expect(headers.get('X-Docflow-Edge-Ip')).toBe('198.51.100.1')
    expect(headers.has('X-Forwarded-For')).toBe(false)
    expect(headers.has('CF-Connecting-IP')).toBe(false)
    expect(headers.has('Cookie')).toBe(false)
    expect(options.redirect).toBe('manual')
    return Response.json({ code: 'minute_quota' }, { status: 429, headers: { 'Retry-After': '9' } })
  })
  vi.stubGlobal('fetch', forward)
  const result = await onRequest({
    request: request({ 'X-Forwarded-For': '127.0.0.1', 'X-Docflow-Edge-Ip': '127.0.0.1', Cookie: 'session=test' }), env,
  })
  expect(result.status).toBe(429)
  expect(result.headers.get('Retry-After')).toBe('9')
  expect(console.warn).toHaveBeenCalledExactlyOnceWith('docflow_live_proxy', {
    stage: 'upstream_response', outcome: 'forwarded', upstreamStatus: 429,
  })
  expect(forward).toHaveBeenCalledExactlyOnceWith(backendOrigin + '/api/extract', expect.anything())
})

it('blocks disabled ingress, Worker subrequests, cross-origin calls, and oversized bodies', async () => {
  const forward = vi.fn()
  vi.stubGlobal('fetch', forward)
  expect((await onRequest({ request: request(), env: { ...env, EDGE_LIVE_ENABLED: 'false' } })).status).toBe(503)
  expect((await onRequest({ request: request({ 'CF-Worker': 'example.com' }), env })).status).toBe(403)
  expect((await onRequest({ request: request({ Origin: 'https://other.pages.dev' }), env })).status).toBe(403)
  expect((await onRequest({ request: request({}, 'x'.repeat(4200)), env })).status).toBe(413)
  expect(forward).not.toHaveBeenCalled()
})

it.each([301, 302, 303, 307, 308])('rejects upstream HTTP %i without forwarding Location', async (status) => {
  const forward = vi.fn().mockResolvedValue(new Response('{"redirect":true}', {
    status, headers: { Location: 'https://untrusted.example/sensitive', 'Content-Type': 'application/json' },
  }))
  vi.stubGlobal('fetch', forward)
  const result = await onRequest({ request: request(), env })
  expect(result.status).toBe(503)
  expect((await result.json()).code).toBe('backend_unavailable')
  expect(result.headers.get('Location')).toBeNull()
  expect(forward).toHaveBeenCalledExactlyOnceWith(backendOrigin + '/api/extract', expect.objectContaining({ redirect: 'manual' }))
  expect(console.warn).toHaveBeenCalledExactlyOnceWith('docflow_live_proxy', {
    stage: 'upstream_response', outcome: 'redirect_rejected', upstreamStatus: status,
  })
})

it('rejects an upstream redirect without Location', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 302 })))
  const result = await onRequest({ request: request(), env })
  expect(result.status).toBe(503)
  expect(console.warn).toHaveBeenCalledExactlyOnceWith('docflow_live_proxy', {
    stage: 'upstream_response', outcome: 'redirect_rejected', upstreamStatus: 302,
  })
})

it('logs fetch exceptions without including sensitive exception details', async () => {
  const cookie = 'session=do-not-log'
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error([secret, body, cookie, '198.51.100.1'].join(' '))))
  const result = await onRequest({ request: request({ Cookie: cookie }), env })
  expect(result.status).toBe(503)
  expect(console.warn).toHaveBeenCalledExactlyOnceWith('docflow_live_proxy', {
    stage: 'fetch_upstream', outcome: 'exception', upstreamStatus: null,
  })
  expect(console.info).not.toHaveBeenCalled()
})

it('distinguishes a fetch timeout without logging the abort reason', async () => {
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort(secret))
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error(secret)))
  const result = await onRequest({ request: request(), env })
  expect(result.status).toBe(503)
  expect(console.warn).toHaveBeenCalledExactlyOnceWith('docflow_live_proxy', {
    stage: 'fetch_upstream', outcome: 'timeout', upstreamStatus: null,
  })
})

it('logs a signing failure before making an upstream request', async () => {
  const forward = vi.fn()
  vi.stubGlobal('fetch', forward)
  vi.spyOn(crypto.subtle, 'sign').mockRejectedValue(new Error(secret))
  const result = await onRequest({ request: request(), env })
  expect(result.status).toBe(503)
  expect(forward).not.toHaveBeenCalled()
  expect(console.warn).toHaveBeenCalledExactlyOnceWith('docflow_live_proxy', {
    stage: 'sign_request', outcome: 'exception', upstreamStatus: null,
  })
})

it('diagnoses non-JSON upstream errors without exposing the upstream body', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(secret, { status: 502 })))
  const result = await onRequest({ request: request(), env })
  expect(result.status).toBe(503)
  expect(await result.text()).not.toContain(secret)
  expect(console.warn).toHaveBeenCalledExactlyOnceWith('docflow_live_proxy', {
    stage: 'upstream_response', outcome: 'unexpected_content_type', upstreamStatus: 502,
  })
})
