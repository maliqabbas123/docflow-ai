import { createContext, useContext } from 'react'
import type { Invoice } from '../types/invoice'
import type { Draft } from '../lib/review'
import type { useLiveExtraction } from './useLiveExtraction'
import type { Records } from '../lib/session'

export const SessionContext = createContext<{
  live: ReturnType<typeof useLiveExtraction>
  records: Records
  sources: Record<string, Invoice>
  update: (id: string, change: (draft: Draft) => Draft) => void
  reset: () => void
  save: () => void
} | null>(null)

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('Review session unavailable.')
  return session
}
