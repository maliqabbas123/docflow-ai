import { lazy, Suspense, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, Check, CircleAlert, CircleCheck, Download, FileText, Layers3, Link2, Save, Sparkles } from 'lucide-react'
import { useSession } from '../../app/session-context'
import { ModeIndicator, ReviewBadge } from '../../components/shared'
import { Button, Input, Tabs } from '../../components/ui/controls'
import { catalog } from '../../data/catalog'
import type { LiveEntry } from '../../lib/live-session'
import type { Invoice } from '../../types/invoice'
import { LiveExtractionPanel } from './LiveExtractionPanel'
import { samples, type Sample } from '../../data/samples'
import { headerLabels, inspectInvoice, lineFields, lineKey, lineLabels, makeCsv, type Draft, type Issue, type MatchDecision } from '../../lib/review'

const PdfViewer = lazy(async () => ({ default: (await import('./PdfViewer')).PdfViewer }))

export function ReviewPage({ liveMode = false }: { liveMode?: boolean }) {
  const { id } = useParams()
  const { records, sources, live, update, save } = useSession()
  const sample = samples.find((entry) => entry.id === id)
  if (!sample) return <main id="main" className="route-state">
    <h1 className="page-title">Invoice not found</h1><Link to="/documents">Back to documents</Link>
  </main>
  if (!liveMode) return <ReviewWorkspace sample={sample} key={sample.id}
    source={sources[sample.id]} draft={records[sample.id]} update={update} save={save} />
  const entry = live.entries[sample.id]
  if (!entry || live.pending === sample.id) {
    return <main id="main" className="route-state">
      <Link className="back-link" to={`/documents/${sample.id}`}><ArrowLeft size={16} aria-hidden /> Sample review</Link>
      <h1 className="page-title">{sample.filename}</h1>
      <LiveExtractionPanel key={sample.id} id={sample.id} />
    </main>
  }
  return <ReviewWorkspace key={`${sample.id}-live`} sample={sample} source={entry.result.invoice} draft={entry.draft}
    update={live.update} save={live.save} liveEntry={entry} />
}

function Field({ field, label, value, issues, onChange, decimal = false, suffix }: {
  field: string
  label: string
  value: string
  issues: Issue[]
  onChange: (value: string) => void
  decimal?: boolean
  suffix?: string
}) {
  const error = issues.find((issue) => issue.field === field)
  return <div className="field">
    <label htmlFor={field}>{label}</label>
    <div className={`input-wrap ${suffix ? 'has-suffix' : ''}`}>
      <Input id={field} value={value} onChange={(event) => onChange(event.target.value)}
        inputMode={decimal ? 'decimal' : 'text'} placeholder="Missing"
        className={decimal ? 'number-input' : ''}
        aria-invalid={Boolean(error)} aria-describedby={error ? `${field}-error` : undefined} />
      {suffix && <span className="input-suffix" aria-hidden>{suffix}</span>}
    </div>
    {error && <p className="field-error" id={`${field}-error`}>{error.message}</p>}
  </div>
}

function ReviewWorkspace({ sample, source, draft, update, save, liveEntry }: {
  sample: Sample
  source: Invoice
  draft: Draft
  update: (id: string, change: (draft: Draft) => Draft) => void
  save: () => void | boolean
  liveEntry?: LiveEntry
}) {
  const { live } = useSession()
  const liveFailure = liveEntry && live.errors[sample.id]
  const [tab, setTab] = useState('preview')
  const [savedNotice, setSavedNotice] = useState('')
  const liveLabel = liveEntry?.restored ? 'Previous Live AI result' : 'Live AI — Gemini extraction'
  const review = inspectInvoice(source, draft)
  const { issues, matches, approved } = review

  function edit(field: string, value: string, resetMatch?: string) {
    update(sample.id, (current) => {
      const decisions = { ...current.decisions }
      if (resetMatch) delete decisions[resetMatch]
      return { fields: { ...current.fields, [field]: value }, decisions, approval: null }
    })
  }

  function choose(id: string, decision?: MatchDecision) {
    update(sample.id, (current) => {
      const decisions = { ...current.decisions }
      if (decision) decisions[id] = decision
      else delete decisions[id]
      return { ...current, decisions, approval: null }
    })
  }

  function approve() {
    update(sample.id, (current) => {
      const state = inspectInvoice(source, current)
      return state.issues.length ? current : { ...current, approval: state.checkpoint }
    })
  }

  function download() {
    const csv = makeCsv(review)
    if (!csv) return
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${sample.filename.replace(/\.pdf$/, '')}${liveEntry ? '-live' : ''}.csv`
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function focusIssue(field: string) {
    setTab('details')
    requestAnimationFrame(() => {
      const target = document.getElementById(field)
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'nearest' })
    })
  }

  return <div className="workspace">
    <header className="workspace-header">
      <div className="workspace-path"><Link to="/documents" className="back-link"><ArrowLeft size={16} aria-hidden /> Documents</Link>
        <span className="path-divider" aria-hidden>/</span><span>{sample.name}</span></div>
      <ModeIndicator liveLabel={liveEntry ? liveLabel : undefined} />
      <div className="workspace-title"><span className="file-icon"><FileText size={22} aria-hidden /></span>
        <div><h1>{sample.filename}</h1><p>{source.supplierName ?? 'Supplier missing'} <span>·</span> {source.invoiceNumber ?? 'Invoice number missing'}</p></div>
        <ReviewBadge approved={approved} issues={issues.length} />
      </div>
      <div className="workspace-actions">
        {!liveEntry && <Link className="button" to={`/documents/${sample.id}/live`}><Sparkles size={16} aria-hidden /> Live AI extraction</Link>}
        <Button onClick={() => { if (save()) setSavedNotice('Live draft saved for this tab.') }}><Save size={16} aria-hidden /> Save draft</Button>
        <Button variant="primary" onClick={approve} disabled={approved || issues.length > 0}
          aria-describedby={issues.length ? 'approval-explanation' : undefined}><Check size={17} aria-hidden /> {approved ? 'Approved' : 'Approve invoice'}</Button>
      </div>
    </header>

    <main id="main" className="workspace-main">
      <Tabs.Root value={tab} onValueChange={setTab} className="workspace-layout">
        <Tabs.List className="tab-list mobile-review-tabs" aria-label="Invoice review panels">
          <Tabs.Trigger value="preview"><FileText size={16} aria-hidden /> Preview</Tabs.Trigger>
          <Tabs.Trigger value="details"><Layers3 size={16} aria-hidden /> Details {issues.length > 0 && <span>{issues.length}</span>}</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content forceMount value="preview" className="preview-pane">
          <Suspense fallback={<div className="pdf-feedback" role="status">Loading PDF viewer…</div>}>
            <PdfViewer filename={sample.filename} />
          </Suspense>
        </Tabs.Content>
        <Tabs.Content forceMount value="details" className="details-pane">
          <div className="review-details">
            <div className="details-heading"><h2 className="section-title">Invoice review</h2><span>{liveEntry ? liveLabel : 'Simulated result'}</span></div>
            {liveEntry && <p role="status" className="live-result-status">{liveFailure ? 'Showing the previous successful extraction.' : liveEntry.restored ? 'Restored from this tab’s previous extraction.' : 'Gemini extraction complete.'} {savedNotice}</p>}
            {liveFailure && <p role="alert" className="live-error">{liveFailure.message} Your previous live draft is still available.</p>}
            {liveEntry?.result.warnings.map((warning) => <p key={warning} className="live-error">{warning}</p>)}
            <section className={`review-summary ${issues.length ? 'summary-warning' : 'summary-clear'}`} aria-labelledby="summary-title">
              {issues.length ? <CircleAlert size={20} aria-hidden /> : <CircleCheck size={20} aria-hidden />}
              <div role="status" aria-live="polite">
                <h3 id="summary-title">{issues.length ? `${issues.length} ${issues.length === 1 ? 'issue needs' : 'issues need'} attention` : approved ? 'Invoice approved' : 'Ready for approval'}</h3>
                {issues.length ? <>
                  <p id="approval-explanation">Resolve these issues before approving this invoice.</p>
                  <ul>{issues.map((issue) => <li key={issue.field}>
                    <button type="button" onClick={() => focusIssue(issue.field)}>{issue.label}</button> <span>· {issue.message}</span>
                  </li>)}</ul>
                </> : <p>{approved ? 'The reviewed data is ready to export.' : 'Validation and catalog checks passed.'}</p>}
              </div>
            </section>

            <section className="details-section" aria-labelledby="invoice-fields">
              <h3 id="invoice-fields">Invoice details</h3>
              <div className="fields-grid">
                {(['supplierName', 'invoiceNumber', 'invoiceDate', 'currency'] as const).map((field) =>
                  <Field key={field} field={field} label={headerLabels[field]} value={draft.fields[field]} issues={issues}
                    onChange={(value) => edit(field, value)} />)}
              </div>
            </section>

            <section className="details-section" aria-labelledby="invoice-amounts">
              <h3 id="invoice-amounts">Amounts</h3>
              <div className="fields-grid amounts-grid">
                {(['subtotalMinor', 'taxMinor', 'totalMinor'] as const).map((field) =>
                  <Field key={field} field={field} label={headerLabels[field]} value={draft.fields[field]} issues={issues}
                    onChange={(value) => edit(field, value)} decimal suffix="GBP" />)}
              </div>
            </section>

            <section className="details-section line-section" aria-labelledby="invoice-lines">
              <div className="section-heading"><h3 id="invoice-lines" tabIndex={-1}>Line items</h3><span className="count">{source.items.length} items</span></div>
              {source.items.map(({ id }, index) => {
                const match = matches[index]
                const decision = draft.decisions[id]
                const matchProblem = match.kind === 'unresolved'
                const matchLabel = match.kind === 'acknowledged' ? 'Unmatched acknowledged'
                  : match.kind === 'unresolved' ? 'Unmatched product'
                  : match.kind === 'exact' ? 'Exact SKU' : match.kind === 'manual' ? 'Manual match' : 'Description match'
                return <fieldset className="line-item" key={id}>
                  <legend className="sr-only">Line {index + 1}</legend>
                  <div className="line-heading"><h4>Line {index + 1}</h4>
                    <span className={`line-status ${matchProblem ? 'line-unmatched' : ''}`}><Link2 size={14} aria-hidden />{matchLabel}</span></div>
                  <div className="line-fields">
                    {lineFields.map((field) => <Field key={field} field={lineKey(id, field)} label={lineLabels[field]}
                      value={draft.fields[lineKey(id, field)]} issues={issues}
                      onChange={(value) => edit(lineKey(id, field), value, ['sku', 'description'].includes(field) ? id : undefined)}
                      decimal={field === 'quantity' || field.endsWith('Minor')} />)}
                  </div>
                  <div className="match-fields">
                    <div className="field">
                      <label htmlFor={lineKey(id, 'match')}>Catalog product</label>
                      <select className="input" id={lineKey(id, 'match')} aria-invalid={matchProblem}
                        value={decision?.kind === 'unmatched' ? '__unmatched' : 'product' in match ? match.product.sku : ''}
                        onChange={(event) => choose(id, event.target.value === '__unmatched' ? { kind: 'unmatched' }
                          : event.target.value ? { kind: 'manual', sku: event.target.value } : undefined)}>
                        <option value="">Use automatic matching</option>
                        {catalog.map((product) => <option key={product.sku} value={product.sku}>{product.name} · {product.sku}</option>)}
                        <option value="__unmatched">Acknowledge unmatched product</option>
                      </select>
                    </div>
                    {'product' in match && <p className="match-note">{match.product.category} / {match.product.brand} / {match.product.productLine}
                      {match.kind === 'similar' && ` · ${Math.round(match.score * 100)}% similarity`}</p>}
                    {match.kind === 'unresolved' && <>
                      {match.suggestion && <p className="match-note">Suggestion: {match.suggestion.product.name} · {Math.round(match.suggestion.score * 100)}% similarity</p>}
                      <Button className="acknowledge-button" onClick={() => choose(id, { kind: 'unmatched' })}>Acknowledge unmatched</Button>
                    </>}
                  </div>
                </fieldset>
              })}
            </section>
            <section className="export-section" aria-labelledby="export-title">
              <div><h3 id="export-title">Export reviewed data</h3><p className="muted">{approved ? 'Download one CSV row per line item.' : 'Approve the invoice to enable CSV export.'}</p></div>
              <Button disabled={!approved} onClick={download}><Download size={16} aria-hidden /> Export CSV</Button>
            </section>
            {liveEntry && <LiveExtractionPanel id={sample.id} />}
          </div>
        </Tabs.Content>
      </Tabs.Root>
    </main>
  </div>
}
