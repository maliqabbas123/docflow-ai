# 02 — UI/UX specification

Status: proposed visual direction, not a pixel-perfect approved design.

## Principles
Operational enterprise software, not a marketing landing page. Use Ramp as aesthetic inspiration, Rossum for review workflow, and Nanonets/Dext for queue patterns; do not copy branding or proprietary assets. Review workspace is the primary portfolio screenshot. Use genuine synthetic data, not decorative metrics. Prioritize obvious tasks and fast access to samples.

## Design tokens
- Light theme; Inter with system sans-serif fallback (self-host or system font if practical).
- Primary #1D4ED8; text #0F172A; secondary #64748B; canvas #F8FAFC; surface #FFFFFF; border #E2E8F0.
- Status: approved #166534 on #DCFCE7; review #92400E on #FEF3C7; failed #991B1B on #FEE2E2; processing #1E40AF on #DBEAFE. Pair color with text/icon.
- Page title 28px/600, section heading 18–20px/600, body 14px, tables 13–14px, supporting labels 12px. 4px spacing base; corners 6–8px; subtle borders; restrained shadows. Lucide icons 16–20px. No gradients, glows, glassmorphism or distracting animation.
- Use shadcn/ui primitives; validate contrast, keyboard focus, semantics and layout on actual rendered pages.

## Layouts and navigation
Milestone 1 opens the Documents queue at `/documents` via `/` and supports direct links to `/documents/:id`. Use a collapsible Documents sidebar, route-aware breadcrumb/header, and persistent Sample mode indicator. Overview and the standalone Product catalog are deferred.

### Overview (P1)
Page heading + upload/sample action; derived KPI counts for total/review/approved/failed; recent documents table. Each KPI filters document queue. Optional simple chart only if backed by demo records and time permits.

### Documents (P0 core; search/filter P1)
Populate the queue with three sample invoices on first visit. Give **Review extraction discrepancy** prominence. Include status tabs and a document list with filename, supplier, date, amount, status, and context-appropriate Review or View action. Empty filtered views offer a way back to all documents. Identify sample results as simulated and use customer-facing labels.

Milestone 2 adds a distinct Live AI extraction action in each sample review. Explain third-party processing before each request. Review live results separately at /documents/:id/live, preserving the sample draft. Rerunning with an existing live draft requires explicit confirmation and replaces that draft only after success. Restored prior live results are labelled as such. Local and initial public extraction use bundled samples only.

### Review (P0)
Focused full-width workspace, without full sidebar. Header: back link, document name, status, save draft and approve. Split pane approximately 46% PDF / 54% review at desktop; optional resize only if affordable. PDF viewer with zoom and page navigation. Right panel: issue summary; invoice details; editable amounts; editable line-item table; catalog match details and selection; export action. Sticky action bar if useful. On small screens use accessible Preview/Details tabs or stacked layout, not a squeezed desktop split. Form fields have labels, errors and keyboard focus. Warnings appear at field and summary level; correction revalidates immediately. Approval disabled with actionable explanation while blockers remain; approved state enables export. Show missing data as missing, not invented.

### Catalog (P1)
Simple read-only table: SKU, category, brand, product line, product; search by name/SKU and optional hierarchy filter. No management CRUD.

## State handling
- Live verification: display Turnstile only on the Live AI review path when configured. Keep the submit action unavailable until the widget supplies a token. Require a fresh token after submission, failure, or expiry.
- Processing: progress indicator with actual stage, no invented percentage.
- Live provider unavailable or quota exhausted: informative error, retry only when appropriate; offer explicit return to sample mode. Never silently substitute fixture data. Label actual live results and cached prior live results separately. Show a persistent mode indicator and clear processing state (observed single-PDF test took 8.97 seconds; do not promise this latency).
- Arithmetic mismatch: explain actual vs expected, focus relevant field.
- Unmatched product: show suggested candidate/similarity (if any), choose catalog item or explicitly acknowledge unmatched.
- Approved record: status text; editing invalidates approval; CSV available only after approval.
- Reset demo: confirmed action restores the three populated sample records and clears drafts, matching decisions and approvals.

## References
- https://ramp.com/accounts-payable
- https://rossum.ai/
- https://nanonets.com/products/data-extraction
- https://dext.com/
- https://ui.shadcn.com/
- https://carbondesignsystem.com/

Review actual screenshots after frontend milestone; check desktop around 1440px and narrow mobile around 390px. These are proposed verification viewports, not claims of testing.
