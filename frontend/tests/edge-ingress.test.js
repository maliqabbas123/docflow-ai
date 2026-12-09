import { afterEach, expect, it, vi } from 'vitest'
import { createHash, createHmac } from 'node:crypto'
import { onRequest } from '../functions/api/extract.js'

const origin = 'https://docflow.pages.dev'
const backendOrigin = 'https://docflow.up.railway.app'
const secret = 'mock-edge-secret-longer-than-32-characters'
const body = '{"sampleId":"standard","turnstileToken":"dummy"}'
const env = {
  EDGE_LIVE_ENABLED: 'true', FRONTEND_ORIGIN: origin, BACKEND_API_ORIGIN: backendOrigin, EDGE_ORIGIN_SECRET: secret,
}

afterEach(() => vi.unstubAllGlobals())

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
    return Response.json({ code: 'minute_quota' }, { status: 429, headers: { 'Retry-After': '9' } })
  })
  vi.stubGlobal('fetch', forward)
  const result = await onRequest({
    request: request({ 'X-Forwarded-For': '127.0.0.1', 'X-Docflow-Edge-Ip': '127.0.0.1' }), env,
  })
  expect(result.status).toBe(429)
  expect(result.headers.get('Retry-After')).toBe('9')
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
