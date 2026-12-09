import { useEffect, useReducer, useState, type ReactNode } from 'react'
import { samples } from '../data/samples'
import { extractSample } from '../lib/extraction'
import { restoreRecords, seedRecords, storageKey, type Records } from '../lib/session'
import type { Invoice } from '../types/invoice'
import type { Draft } from '../lib/review'
import { Button } from '../components/ui/controls'
import { SessionContext } from './session-context'
import { useLiveExtraction } from './useLiveExtraction'

type Action = { type: 'replace'; records: Records } | { type: 'edit'; id: string; change: (draft: Draft) => Draft }

function reducer(records: Records, action: Action) {
  if (action.type === 'replace') return action.records
  return { ...records, [action.id]: action.change(records[action.id]) }
}

async function sampleSources() {
  return Object.fromEntries(await Promise.all(samples.map(async ({ id }) => {
    const { invoice } = await extractSample({ sampleId: id })
    return [id, invoice] as const
  })))
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const live = useLiveExtraction()
  const [records, dispatch] = useReducer(reducer, {})
  const [sources, setSources] = useState<Record<string, Invoice> | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [notice, setNotice] = useState('')
  const [storageFailed, setStorageFailed] = useState(false)

  useEffect(() => {
    let current = true
    void sampleSources().then((loaded) => {
      if (!current) return
      try {
        const { records, recovered } = restoreRecords(loaded, sessionStorage.getItem(storageKey))
        dispatch({ type: 'replace', records })
        if (recovered) setNotice('Available draft edits were restored. Some saved data or approvals could not be recovered.')
      } catch {
        setStorageFailed(true)
        dispatch({ type: 'replace', records: seedRecords(loaded) })
      }
      setSources(loaded)
    }).catch(() => { if (current) setLoadFailed(true) })
    return () => { current = false }
  }, [attempt])

  function persist(updated: Records) {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ version: 1, records: updated }))
      setStorageFailed(false)
      return true
    } catch {
      setStorageFailed(true)
      return false
    }
  }

  useEffect(() => {
    if (sources) persist(records)
  }, [sources, records])

  useEffect(() => {
    if (!storageFailed && !live.storageError) return
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [storageFailed, live.storageError])

  if (loadFailed) return <main className="route-state">
    <h1 className="page-title">Sample invoices could not be loaded</h1>
    <Button onClick={() => { setLoadFailed(false); setAttempt((value) => value + 1) }}>Retry</Button>
  </main>
  if (!sources) return <main className="route-state" role="status">Loading sample invoices…</main>

  return (
    <SessionContext.Provider value={{
      live, sources, records,
      update: (id, change) => {
        setNotice('')
        dispatch({ type: 'edit', id, change })
      },
      reset: () => {
        live.reset()
        dispatch({ type: 'replace', records: seedRecords(sources) })
        setNotice('Demo reset. All three original invoices are available.')
      },
      save: () => { setNotice(persist(records) ? 'Draft saved for this tab.' : '') },
    }}>
      <div className="session-notice" role="status" aria-live="polite">
        {storageFailed ? 'Draft storage is unavailable. Your edits are open in this tab and may be lost on reload.' : notice}
      </div>
      {children}
    </SessionContext.Provider>
  )
}
