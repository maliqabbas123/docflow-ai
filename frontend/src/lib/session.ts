import { catalog } from '../data/catalog'
import { inspectInvoice, makeDraft, type Draft, type MatchDecision } from './review'
import type { Invoice } from '../types/invoice'

export const storageKey = 'docflow-review-v1'
export type Records = Record<string, Draft>
type Sources = Record<string, Invoice>

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function decisionOf(value: unknown): MatchDecision | undefined {
  if (!isObject(value)) return
  if (value.kind === 'unmatched') return { kind: 'unmatched' }
  if (value.kind === 'manual' && typeof value.sku === 'string' && catalog.some(({ sku }) => sku === value.sku)) {
    return { kind: 'manual', sku: value.sku }
  }
}

export function seedRecords(sources: Sources): Records {
  return Object.fromEntries(Object.entries(sources).map(([id, invoice]) => [id, makeDraft(invoice)]))
}

export function restoreRecords(sources: Sources, raw: string | null) {
  const records = seedRecords(sources)
  let recovered = false
  if (raw === null) return { records, recovered }
  try {
    const saved: unknown = JSON.parse(raw)
    if (!isObject(saved) || saved.version !== 1 || !isObject(saved.records)) {
      return { records, recovered: true }
    }
    for (const [id, draft] of Object.entries(records)) {
      const entry = saved.records[id]
      if (!isObject(entry) || !isObject(entry.fields)) {
        recovered = true
        continue
      }
      for (const key of Object.keys(draft.fields)) {
        const value = entry.fields[key]
        if (typeof value === 'string') draft.fields[key] = value
        else recovered = true
      }
      if (isObject(entry.decisions)) {
        for (const item of sources[id].items) {
          const value = entry.decisions[item.id]
          if (value === undefined) continue
          const decision = decisionOf(value)
          if (decision) draft.decisions[item.id] = decision
          else recovered = true
        }
      } else recovered = true
      if (typeof entry.approval === 'string') {
        draft.approval = entry.approval
        if (!inspectInvoice(sources[id], draft).approved) {
          draft.approval = null
          recovered = true
        }
      } else if (entry.approval !== null) recovered = true
    }
  } catch {
    recovered = true
  }
  return { records, recovered }
}
