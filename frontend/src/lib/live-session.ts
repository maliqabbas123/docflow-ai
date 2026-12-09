import { samples } from '../data/samples'
import { isLiveResult, type LiveResult } from './extraction'
import type { Draft } from './review'
import { restoreRecords } from './session'

export const liveStorageKey = 'docflow-live-review-v1'
export interface LiveEntry {
  result: LiveResult
  draft: Draft
  restored: boolean
}

export type LiveEntries = Partial<Record<string, LiveEntry>>

export function readLiveEntries(raw: string | null) {
  const entries: LiveEntries = {}
  let recovered = false
  if (!raw) return { entries, recovered }
  try {
    const saved = JSON.parse(raw)
    if (saved?.version !== 1 || !saved.entries || typeof saved.entries !== 'object') {
      return { entries, recovered: true }
    }
    for (const { id } of samples) {
      if (!Object.hasOwn(saved.entries, id)) continue
      const entry = saved.entries[id]
      if (!isLiveResult(entry?.result)) {
        recovered = true
        continue
      }
      const restored = restoreRecords(
        { [id]: entry.result.invoice },
        JSON.stringify({ version: 1, records: { [id]: entry.draft } }),
      )
      entries[id] = { result: entry.result, draft: restored.records[id], restored: true }
      recovered ||= restored.recovered
    }
  } catch {
    recovered = true
  }
  return { entries, recovered }
}
