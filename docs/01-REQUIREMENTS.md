# 01 — Product requirements

Status: v1 portfolio demo released and hosted verification completed on 2026-12-11. The [progress log](05-PROGRESS.md) records the owner’s acceptance evidence.

## Purpose and audience
DocFlow AI (working name) demonstrates how finance, procurement and operations teams can turn invoices into reviewed, standardized data. Primary audience: prospective software agency clients; secondary audience: engineering recruiters. The demo is independent of any employer product. Two development days target; minimize cash spend within the overall PKR 0–3,000 portfolio budget.

## Core flow
Select a bundled synthetic invoice (or run genuine AI extraction on an allowlisted bundled synthetic invoice locally or online) → extract → validate → match catalog → review/correct → approve → export CSV. Make sample mode the default, immediately accessible without login or API keys.

## Scope and acceptance criteria
| ID | Priority | Requirement / acceptance criterion |
|---|---|---|
| R01 | P0 | Load bundled PDFs and deterministic extraction fixtures; show `Sample mode — simulated extraction`. At least three scenarios: standard invoice, extraction discrepancy (£600.00 printed total, £620.00 simulated total), multi-page unmatched products. |
| R02 | P0 | Render PDF preview with page navigation and zoom; Milestone 2 local live extraction and initial public live extraction accept bundled synthetic sample IDs only, with PDFs limited to 5 MiB and 3 pages. Local file upload is deferred. Arbitrary public PDF uploads require explicit approval for a future scope change. Public Sample mode runs from static assets. |
| R03 | P0 | Genuine server-side AI extraction accepts a synthetic PDF and returns schema-validated invoice fields and line items. Provider failure is visible; never report mock output as live. At least one actual application-integrated provider smoke test is required before claiming functionality. Standalone provider tests do not satisfy this requirement. |
| R04 | P0 | Extract supplier, invoice number, invoice date, currency, subtotal, tax, total and line items (description, SKU if present, quantity, unit price, line amount); missing or uncertain values remain null and reviewable. |
| R05 | P0 | Edit extracted fields and line items; re-run validation on edits. Support a draft within the current browser session. |
| R06 | P0 | Validate required fields, sum of line amounts, quantity × unit price, and subtotal + tax = total for simple invoices without discounts or shipping. Use integer minor units and explicit currency/rounding policy. Show affected fields and expected totals. |
| R07 | P0 | Map extracted lines to a synthetic Category → Brand → Product line → Product catalog, exact SKU first, then deterministic fuzzy matching; show unresolved matches and allow manual catalog choice or explicitly mark unmatched for review. Score is similarity, not probability. |
| R08 | P0 | Block approval on unresolved blocking validation errors; require explicit acknowledgement or resolution of unmatched product. Edits invalidate prior approval. Export approved data as CSV with one row per line item, repeated invoice fields and matched SKU; escape values and neutralize spreadsheet formula injection. |
| R09 | P0 | Show processing, failure and retry states; use accessible labels and explicit status text. Retry live extraction only under configured budget controls. Public extraction requires signed ingress, server-side Turnstile verification, and durable quotas. |
| R10 | P1 | Dashboard with derived counts (total, awaiting review, approved, failed) and recent activity. Counts navigate to the corresponding queue. |
| R11 | P1 | Search and filter document queue by filename/supplier/status. |
| R12 | P1 | Read-only searchable product catalog with SKU and hierarchy. |
| R13 | P2 | Optional bounding boxes only if genuine coordinates available; labelled integration preview; simplified history. Drop first if time is short. |

## Exclusions
No auth, billing, multi-tenancy, admin CRUD, live accounting integration, production queues, persistent cloud storage, enterprise OCR fallback, model training or production-scale guarantees. No real customer documents. No fake buttons or fake accuracy statistics.

## Demo dataset
At least three fictional PDFs paired with fixture results and a compact independently authored product catalog (suggested 15–30 products). Include a correct invoice with a faithful fixture, an intentional extraction discrepancy with a correct source, and a multi-page invoice with an out-of-catalog product; use GBP as the supported currency. Use exact sample amounts and a documented rounding rule. Dashboard counts must reflect records actually present. Milestone 1 seeds the three samples on first visit and reset. Known sample review URLs open directly in fresh sessions. Preserve invalid draft text and recheck validation and matching before honoring a restored approval.

## Release acceptance

The released P0 workflow covers sample and genuine hosted extraction, review, validation, matching, approval and export. The [progress log](05-PROGRESS.md#hosted-release-closeout--2026-12-11) records the checks completed and the hosted `Retry-After` evidence gap. P1 dashboard, search and standalone catalog work, P2 bounding boxes, and portfolio presentation materials are outside the development closeout.
