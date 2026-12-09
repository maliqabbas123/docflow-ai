import { useEffect, useRef, useState } from 'react'
import { extractLive, isLiveResult, LiveExtractionError } from '../lib/extraction'
import { liveStorageKey, readLiveEntries, type LiveEntries } from '../lib/live-session'
import { makeDraft, type Draft } from '../lib/review'

interface LiveFailure {
  code: string
  message: string
  retryAt: number
}

export function useLiveExtraction() {
  const [initial] = useState(() => {
    try {
      return readLiveEntries(sessionStorage.getItem(liveStorageKey))
    } catch {
      return { entries: {}, recovered: true }
    }
  })
  const [entries, setEntries] = useState<LiveEntries>(initial.entries)
  const [errors, setErrors] = useState<Partial<Record<string, LiveFailure>>>({})
  const [pending, setPending] = useState<string | null>(null)
  const [storageError, setStorageError] = useState(false)
  const activeRequest = useRef<{ ignored: boolean } | null>(null)

  useEffect(() => {
    try {
      if (Object.keys(entries).length) sessionStorage.setItem(liveStorageKey, JSON.stringify({ version: 1, entries }))
      else sessionStorage.removeItem(liveStorageKey)
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }, [entries])

  async function run(id: string, token?: string) {
    if (activeRequest.current) return
    const request = { ignored: false }
    activeRequest.current = request
    setPending(id)
    setErrors((current) => ({ ...current, [id]: undefined }))
    try {
      const result = await extractLive({ sampleId: id, turnstileToken: token })
      if (!isLiveResult(result)) throw new LiveExtractionError('invalid_response', 'Live invoice data could not be verified.')
      if (!request.ignored) setEntries((current) => ({ ...current, [id]: { result, draft: makeDraft(result.invoice), restored: false } }))
    } catch (error) {
      if (!request.ignored) {
        const failure = error instanceof LiveExtractionError
          ? { code: error.code, message: error.message, retryAt: Date.now() + error.retryAfter * 1000 }
          : { code: 'unexpected', message: 'The extraction could not be completed. Try again.', retryAt: 0 }
        setErrors((current) => ({ ...current, [id]: failure }))
      }
    } finally {
      activeRequest.current = null
      setPending(null)
    }
  }

  function update(id: string, change: (draft: Draft) => Draft) {
    setEntries((current) => {
      const entry = current[id]
      return entry ? { ...current, [id]: { ...entry, draft: change(entry.draft) } } : current
    })
  }

  function reset() {
    if (activeRequest.current) activeRequest.current.ignored = true
    setEntries({})
    setErrors({})
  }

  function save() {
    try {
      sessionStorage.setItem(liveStorageKey, JSON.stringify({ version: 1, entries }))
      setStorageError(false)
      return true
    } catch {
      setStorageError(true)
      return false
    }
  }

  return { entries, errors, pending, storageError, recovered: initial.recovered, run, update, reset, save }
}
