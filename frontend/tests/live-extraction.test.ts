import { afterEach, describe, expect, it, vi } from 'vitest'
import { samples } from '../src/data/samples'
import { extractLive, isLiveResult } from '../src/lib/extraction'
import { readLiveEntries } from '../src/lib/live-session'
import { inspectInvoice, makeDraft } from '../src/lib/review'

const sample = samples[1]
const invoice = {
  ...sample.invoice,
  totalMinor: 60000,
  items: sample.invoice.items.map((item, index) => ({ ...item, id: `line-${index + 1}` })),
}
const live = { mode: 'live', warnings: [], invoice }

afterEach(() => vi.unstubAllGlobals())

describe('live extraction adapter', () => {
  it('posts only a sample ID and uses the typed live response', async () => {
    const request = vi.fn().mockResolvedValue(Response.json(live))
    vi.stubGlobal('fetch', request)
    await expect(extractLive({ sampleId: sample.id })).resolves.toEqual(live)
    expect(request).toHaveBeenCalledWith('/api/extract', expect.objectContaining({
      method: 'POST', body: '{"sampleId":"discrepancy"}',
    }))
    expect(sample.invoice.totalMinor).toBe(62000)
  })

  it('sends the single-use challenge token with a live request', async () => {
    const request = vi.fn().mockResolvedValue(Response.json(live))
    vi.stubGlobal('fetch', request)
    await extractLive({ sampleId: sample.id, turnstileToken: 'challenge-token' })
    expect(request).toHaveBeenCalledWith('/api/extract', expect.objectContaining({
      body: '{"sampleId":"discrepancy","turnstileToken":"challenge-token"}',
    }))
  })

  it('surfaces typed provider quota failures and cooldowns', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(
      { code: 'minute_quota', message: 'Wait one minute.' },
      { status: 429, headers: { 'Retry-After': '60' } },
    )))
    await expect(extractLive({ sampleId: sample.id })).rejects.toMatchObject({
      code: 'minute_quota', retryAfter: 60,
    })
  })

  it('preserves a rolling daily Retry-After from the API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(
      { code: 'daily_quota', message: 'Daily quota exhausted.' },
      { status: 429, headers: { 'Retry-After': '86300' } },
    )))
    await expect(extractLive({ sampleId: sample.id })).rejects.toMatchObject({
      code: 'daily_quota', retryAfter: 86300,
    })
  })

  it('rejects simulated or ill-typed responses instead of substituting fixtures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ ...live, mode: 'sample' }))
      .mockResolvedValueOnce(Response.json({ ...live, invoice: { ...invoice, totalMinor: '60000' } })))
    await expect(extractLive({ sampleId: sample.id })).rejects.toMatchObject({ code: 'invalid_response' })
    await expect(extractLive({ sampleId: sample.id })).rejects.toMatchObject({ code: 'invalid_response' })
  })

  it('surfaces backend unavailability and leaves sample data usable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(extractLive({ sampleId: sample.id })).rejects.toMatchObject({ code: 'backend_unavailable' })
    expect(inspectInvoice(sample.invoice, makeDraft(sample.invoice)).issues[0].field).toBe('totalMinor')
  })
})

describe('live review', () => {
  it('keeps missing values reviewable and blocks an empty invoice', () => {
    const missing = { ...invoice, supplierName: null, totalMinor: null, items: [] }
    expect(isLiveResult({ ...live, invoice: missing })).toBe(true)
    const draft = makeDraft(missing)
    expect(draft.fields.supplierName).toBe('')
    expect(inspectInvoice(missing, draft).issues.map(({ field }) => field)).toContain('invoice-lines')
  })

  it('restores prior live data separately and clears stale approval', () => {
    const draft = makeDraft(invoice)
    draft.approval = inspectInvoice(invoice, draft).checkpoint
    draft.fields.totalMinor = '600.'
    const restored = readLiveEntries(JSON.stringify({
      version: 1, entries: { discrepancy: { result: live, draft } },
    }))
    const entry = restored.entries.discrepancy
    expect(restored.recovered).toBe(true)
    expect(entry?.restored).toBe(true)
    expect(entry?.draft.fields.totalMinor).toBe('600.')
    expect(entry?.draft.approval).toBeNull()
    expect(sample.invoice.totalMinor).toBe(62000)
  })
})
