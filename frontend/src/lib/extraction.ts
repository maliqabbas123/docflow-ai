import { samples } from '../data/samples'
import type { ExtractionService } from '../types/invoice'

export const extractSample: ExtractionService = async ({ sampleId }) => {
  const sample = samples.find(({ id }) => id === sampleId)
  if (!sample) throw new Error('Sample invoice not found.')
  return { mode: 'sample', invoice: structuredClone(sample.invoice), warnings: [] }
}

export type LiveResult = Awaited<ReturnType<ExtractionService>> & { mode: 'live' }

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function nullableText(value: unknown) {
  return value === null || (typeof value === 'string' && value.trim().length > 0 && value.length <= 300)
}

function minor(value: unknown) {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999_999_999_999)
}

export function isLiveResult(value: unknown): value is LiveResult {
  if (!object(value) || value.mode !== 'live' || !object(value.invoice)
      || !Array.isArray(value.warnings) || !value.warnings.every((warning) => typeof warning === 'string')) return false
  const invoice = value.invoice
  if (!nullableText(invoice.supplierName) || !nullableText(invoice.invoiceNumber) || !nullableText(invoice.invoiceDate)
      || (invoice.currency !== null && invoice.currency !== 'GBP')
      || !minor(invoice.subtotalMinor) || !minor(invoice.taxMinor) || !minor(invoice.totalMinor)
      || !Array.isArray(invoice.items) || invoice.items.length > 60) return false
  const ids = new Set<string>()
  return invoice.items.every((item: unknown) => {
    if (!object(item) || typeof item.id !== 'string' || !/^line-[1-9]\d*$/.test(item.id) || ids.has(item.id)) return false
    ids.add(item.id)
    const quantity = item.quantity
    return nullableText(item.description) && nullableText(item.sku)
      && (quantity === null || (typeof quantity === 'number' && quantity >= 0 && quantity <= 999_999_999
        && /^\d+(?:\.\d{1,3})?$/.test(String(quantity))))
      && minor(item.unitPriceMinor) && minor(item.lineTotalMinor)
  })
}

export class LiveExtractionError extends Error {
  constructor(readonly code: string, message: string, readonly retryAfter = 0) {
    super(message)
  }
}

export const extractLive: ExtractionService = async ({ sampleId, turnstileToken }) => {
  try {
    const response = await fetch(`${import.meta.env.VITE_API_ORIGIN?.replace(/\/$/, '') ?? ''}/api/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sampleId, turnstileToken }),
      signal: AbortSignal.timeout(75_000),
    })
    const payload: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      if (object(payload) && typeof payload.code === 'string' && typeof payload.message === 'string') {
        const seconds = Number(response.headers.get('Retry-After'))
        throw new LiveExtractionError(payload.code, payload.message, Number.isFinite(seconds) ? Math.min(Math.max(0, seconds), 86_400) : 0)
      }
      throw new LiveExtractionError('backend_unavailable', 'The local extraction backend is unavailable. You can continue in sample mode.')
    }
    if (!isLiveResult(payload)) {
      throw new LiveExtractionError('invalid_response', 'The backend did not return a valid live invoice.')
    }
    return payload
  } catch (error) {
    if (error instanceof LiveExtractionError) throw error
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new LiveExtractionError('provider_timeout', 'Extraction took too long. You can try again.')
    }
    throw new LiveExtractionError('backend_unavailable', 'The local extraction backend is unavailable. You can continue in sample mode.')
  }
}
