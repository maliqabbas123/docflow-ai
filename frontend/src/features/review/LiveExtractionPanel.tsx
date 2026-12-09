import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { LoaderCircle, Sparkles } from 'lucide-react'
import { useSession } from '../../app/session-context'
import { Button, ConfirmDialog } from '../../components/ui/controls'
import { TurnstileChallenge } from './TurnstileChallenge'

const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY

export function LiveExtractionPanel({ id }: { id: string }) {
  const { live } = useSession()
  const entry = live.entries[id]
  const failure = live.errors[id]
  const retryAt = failure?.retryAt ?? 0
  const [token, setToken] = useState<string | null>(null)
  const [generation, setGeneration] = useState(0)
  const [readyAt, setReadyAt] = useState(0)

  useEffect(() => {
    if (!retryAt) return
    const timer = window.setTimeout(() => setReadyAt(retryAt), Math.max(0, retryAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [retryAt])

  const coolingDown = retryAt > readyAt
  const blocked = Boolean(siteKey && !token) || live.pending !== null || coolingDown || (failure?.code === 'daily_quota' && !retryAt)
  const busy = live.pending === id
  const label = failure ? 'Retry Live AI extraction' : entry ? 'Run Live AI again' : 'Run Live AI extraction'
  function run() {
    if (blocked) return
    setToken(null)
    setGeneration((value) => value + 1)
    void live.run(id, token ?? undefined)
  }
  const action = <Button variant={entry ? 'secondary' : 'primary'} disabled={blocked}>
    {busy ? <LoaderCircle size={16} className="spinner" aria-hidden /> : <Sparkles size={16} aria-hidden />}
    {busy ? 'Extracting invoice…' : label}
  </Button>

  return <section className="live-panel" aria-labelledby="live-panel-title">
    <div className="section-heading">
      <h2 id="live-panel-title" className="section-title">Live AI extraction</h2>
      {entry && <Link className="review-link" to={`/documents/${id}`}>Open sample review</Link>}
    </div>
    <p className="muted">Running extraction sends this bundled synthetic PDF to Google Gemini. The sample review is stored separately.</p>
    {busy && <p role="status">Waiting for the extraction service. You can return to the sample review while this runs.</p>}
    {failure && !entry && <p className="live-error" role="alert">{failure.message}</p>}
    {coolingDown && <p role="status">Retry becomes available after the rate limit cools down.</p>}
    {live.recovered && <p className="muted">Some saved live review data could not be restored.</p>}
    {live.storageError && <p role="alert">Draft storage is unavailable. Live edits may be lost on reload.</p>}
    {siteKey && !busy && !coolingDown && <TurnstileChallenge key={generation} siteKey={siteKey} onToken={setToken} />}
    {entry && !busy ? <ConfirmDialog trigger={action} title="Replace the live draft?" action="Run Live AI"
      onConfirm={run}>
      A successful extraction will replace this live draft, including edits, matches, and approval. The sample review is stored separately.
    </ConfirmDialog> : <div><Button variant="primary" disabled={blocked} onClick={run}>
      {busy ? <LoaderCircle size={16} className="spinner" aria-hidden /> : <Sparkles size={16} aria-hidden />}
      {busy ? 'Extracting invoice…' : label}
    </Button></div>}
  </section>
}
