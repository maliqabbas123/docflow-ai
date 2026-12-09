import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, FileSearch, FileText, FolderOpen, PanelLeftClose, PanelLeftOpen, RotateCcw } from 'lucide-react'
import { useSession } from '../../app/session-context'
import { Brand, ModeIndicator, ReviewBadge } from '../../components/shared'
import { Button, ConfirmDialog, Tabs } from '../../components/ui/controls'
import { samples } from '../../data/samples'
import { inspectInvoice, pounds } from '../../lib/review'

export function DocumentsPage() {
  const [collapsed, setCollapsed] = useState(false)
  const [filter, setFilter] = useState('all')
  const { records, sources, reset } = useSession()
  const rows = samples.map((sample) => ({ sample, review: inspectInvoice(sources[sample.id], records[sample.id]) }))
  const needsAttention = rows.filter(({ review }) => review.issues.length > 0).length
  const approved = rows.filter(({ review }) => review.approved).length

  return (
    <div className={`shell ${collapsed ? 'shell-collapsed' : ''}`}>
      <aside className="sidebar" aria-label="Workspace sidebar">
        <div className="sidebar-brand"><Brand /></div>
        <div className="sidebar-caption">Workspace</div>
        <nav aria-label="Main navigation">
          <Link to="/documents" className="nav-item" aria-current="page" title="Documents">
            <FolderOpen size={19} aria-hidden /><span>Documents</span>
          </Link>
        </nav>
        <Button className="sidebar-toggle" variant="ghost" onClick={() => setCollapsed(!collapsed)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}<span>Collapse sidebar</span>
        </Button>
      </aside>
      <div className="shell-body">
        <header className="topbar"><span className="crumb">Workspace <span>/</span> <strong>Documents</strong></span><ModeIndicator /></header>
        <main id="main" className="documents-main">
          <div className="page-heading">
            <div><h1 className="page-title">Documents</h1><p className="muted">Review extracted invoice data, resolve issues, and export approved records.</p></div>
            <ConfirmDialog title="Reset the demo?" action="Reset demo" onConfirm={() => { reset(); setFilter('all') }}
              trigger={<Button><RotateCcw size={16} aria-hidden /> Reset demo</Button>}>
              Restore the three original sample invoices and clear sample and live drafts, matches, and approvals.
            </ConfirmDialog>
          </div>

          <section className="scenario-banner" aria-labelledby="scenario-title">
            <div className="scenario-icon"><FileSearch size={25} aria-hidden /></div>
            <div>
              <h2 id="scenario-title">Explore an extraction discrepancy</h2>
              <p>Compare the simulated result with the source invoice and correct the total before approval.</p>
            </div>
            <Link className="button" data-variant="primary" to="/documents/discrepancy">
              Review extraction discrepancy <ArrowRight size={16} aria-hidden />
            </Link>
          </section>

          <section className="queue" aria-labelledby="queue-title">
            <div className="queue-title"><h2 id="queue-title" className="section-title">Invoice queue</h2><span className="count">{rows.length} invoices</span></div>
            <Tabs.Root value={filter} onValueChange={setFilter}>
              <Tabs.List className="tab-list queue-tabs" aria-label="Invoice status">
                <Tabs.Trigger value="all">All documents <span>{rows.length}</span></Tabs.Trigger>
                <Tabs.Trigger value="attention">Needs attention <span>{needsAttention}</span></Tabs.Trigger>
                <Tabs.Trigger value="approved">Approved <span>{approved}</span></Tabs.Trigger>
              </Tabs.List>
              {['all', 'attention', 'approved'].map((tab) => {
                const shown = rows.filter(({ review }) => tab === 'all' || (tab === 'attention' ? review.issues.length > 0 : review.approved))
                return <Tabs.Content value={tab} key={tab}>
                  {shown.length ? <table className="queue-table" role="table" aria-label="Invoices">
                    <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Document</th><th role="columnheader" scope="col">Supplier</th><th role="columnheader" scope="col">Invoice date</th>
                      <th role="columnheader" scope="col" className="amount">Total</th><th role="columnheader" scope="col">Status</th><th role="columnheader" scope="col"><span className="sr-only">Action</span></th></tr></thead>
                    <tbody role="rowgroup">{shown.map(({ sample, review }) => <tr role="row" key={sample.id}>
                      <td role="cell"><div className="queue-file"><span className="file-icon"><FileText size={19} aria-hidden /></span>
                        <div><strong>{sample.name}</strong><span className="filename">{sample.filename}</span></div></div></td>
                      <td role="cell" className="queue-supplier">{review.invoice.supplierName ?? 'Missing'}</td>
                      <td role="cell" className="queue-date">{review.invoice.invoiceDate ?? 'Missing'}</td>
                      <td role="cell" className="queue-amount amount">{review.invoice.totalMinor === null ? 'Missing' : pounds(review.invoice.totalMinor)}</td>
                      <td role="cell"><ReviewBadge approved={review.approved} issues={review.issues.length} /></td>
                      <td role="cell"><Link className="review-link" to={`/documents/${sample.id}`}
                        aria-label={`${review.approved ? 'View' : 'Review'} ${sample.name.toLowerCase()}`}>{review.approved ? 'View' : 'Review'} <ArrowRight size={14} aria-hidden /></Link></td>
                    </tr>)}</tbody>
                  </table> : <div className="empty"><FolderOpen size={24} aria-hidden /><p>No invoices in this view.</p>
                    <Button onClick={() => setFilter('all')}>Show all documents</Button></div>}
                </Tabs.Content>
              })}
            </Tabs.Root>
          </section>
          <p className="queue-note">This workspace contains fictional invoices and simulated extraction results.</p>
        </main>
      </div>
    </div>
  )
}
