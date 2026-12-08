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
App shell: collapsible sidebar with Overview, Documents, Product catalog; breadcrumb/header; clear persistent Sample mode indicator. First visit offers direct access to a sample review, no login. Use route-aware navigation. Proposed routes `/`, `/documents`, `/documents/:id`, `/catalog`.

### Overview (P1)
Page heading + upload/sample action; derived KPI counts for total/review/approved/failed; recent documents table. Each KPI filters document queue. Optional simple chart only if backed by demo records and time permits.

### Documents (P0 core; search/filter P1)
Primary upload/sample action, visible fixture selector, status tabs, document list with filename, supplier, date, amount, status and context-appropriate Review/View/Retry action. Provide distinct actions: Load sample (instant simulated extraction) and Run live AI (bundled synthetic PDF, enabled only when public API is ready). Arbitrary uploads are local-only; never invite customer invoices in the hosted demo. Explain third-party AI processing before live inference. Empty state explains how to begin.

### Review (P0)
Focused full-width workspace, without full sidebar. Header: back link, document name, status, save draft and approve. Split pane approximately 46% PDF / 54% review at desktop; optional resize only if affordable. PDF viewer with zoom and page navigation. Right panel: issue summary; invoice details; editable amounts; editable line-item table; catalog match details and selection; export action. Sticky action bar if useful. On small screens use accessible Preview/Details tabs or stacked layout, not a squeezed desktop split. Form fields have labels, errors and keyboard focus. Warnings appear at field and summary level; correction revalidates immediately. Approval disabled with actionable explanation while blockers remain; approved state enables export. Show missing data as missing, not invented.

### Catalog (P1)
Simple read-only table: SKU, category, brand, product line, product; search by name/SKU and optional hierarchy filter. No management CRUD.

## State handling
- Processing: progress indicator with actual stage, no invented percentage.
- Live provider unavailable or quota exhausted: informative error, retry only when appropriate; offer explicit return to sample mode. Never silently substitute fixture data. Label actual live results and cached prior live results separately. Show a persistent mode indicator and clear processing state (observed single-PDF test took 8.97 seconds; do not promise this latency).
- Arithmetic mismatch: explain actual vs expected, focus relevant field.
- Unmatched product: show suggested candidate/similarity (if any), choose catalog item or explicitly acknowledge unmatched.
- Approved record: status text; editing invalidates approval; CSV available only after approval.
- Reset demo: explicit action restores sample data and clears drafts.

## References
- https://ramp.com/accounts-payable
- https://rossum.ai/
- https://nanonets.com/products/data-extraction
- https://dext.com/
- https://ui.shadcn.com/
- https://carbondesignsystem.com/

Review actual screenshots after frontend milestone; check desktop around 1440px and narrow mobile around 390px. These are proposed verification viewports, not claims of testing.
