# 04 — Implementation and testing plan

Status: completed development plan retained for reference. The public release passed hosted acceptance on 2026-12-11. The original timeboxes are planning estimates. See the [release closeout](05-PROGRESS.md#hosted-release-closeout--2026-12-11) for results and deferred portfolio work.

## Milestone 1 — Day 1: sample-first frontend (target 5–7 focused hours)
1. Scaffold frontend and dependencies; document commands. Establish shared types, synthetic catalog, and three original sample PDF/fixture pairs. No external API required.
2. Implement review-first UI, PDF viewing, deterministic amount validation, product matching and correction; approve/export and reset. Include a populated document queue with a prominent discrepancy action. Defer overview, standalone catalog and free-text queue search. Verify direct links and versioned session restore.
3. Test pure business rules and demo workflow. Run lint/typecheck/build. Review rendered desktop and mobile screens; owner approves visual direction before polishing secondary screens.

Gate: a fresh browser can load a synthetic PDF, correct a mismatch, choose/acknowledge unmatched product, approve, and export. Sample extraction is labelled; no actual API call.

## Milestone 2 — Day 2: genuine extraction and release preparation (target 5–7 focused hours)
1. Build FastAPI adapter with verified Gemini baseline from 06-AI-PROVIDERS.md, input validation and common response contract. Standalone smoke test already passed; repeat through actual application. Keep live switches off by default. Test with stubbed provider and a real synthetic PDF if key/quota permits.
2. Integrate local live mode through an allowlisted sample-ID route ready for later release review with identical invoice contract, truthful labels and graceful errors. Verify no secret leakage, no arbitrary public uploads, no fallback impersonating live results. Use in-process quotas locally. Keep public mode fail-closed until a shared durable limiter and release approval are in place.
3. Test the local integration, document outcomes and stop at the backend integration review gate. Prepare publication assets within the separately approved release scope. Public deployment is a separate owner-approved step. Backend remains independently runnable.

Gate: verified real extraction, or clearly recorded blocked status; sample site builds and runs and local acceptance criteria are checked. No claim of live functionality if only mocks passed. Hosted live release requires actual remote smoke test, quota/concurrency checks, free-tier and privacy confirmation, and owner approval.

## Test matrix
| Test | Expected |
|---|---|
| Clean sample | Fields and totals consistent; approval possible |
| Extraction discrepancy | PDF prints £600.00; fixture contains £620.00; changing the extracted value to £600.00 clears the blocker |
| Line calculation mismatch | Blocking warning and expected value |
| Missing amount or invoice number | Missing data visible; approval blocked |
| Exact SKU vs fuzzy match | Exact match preferred; deterministic candidates; unresolved below threshold |
| Manual match or explicit unmatched acknowledgement | Review state updated; approval rules apply |
| Edit approved record | Approval invalidated |
| CSV | Correct rows/headers, escaped quotes/commas/newlines, formula injection neutralized |
| Sample reset | Three original records restored; no provider call |
| Fresh direct link and restore | Known sample opens in a fresh session; invalid draft text survives reload and stale approval is revoked |
| Invalid/oversize/too-many-pages PDF | Rejected before provider call |
| Provider timeout/429/invalid JSON | Typed error; no false success; no unbounded retry |
| Live mode off | No provider call possible by default |
| Public unknown sample ID, URL or file | Reject before provider call |
| Public quota exhausted / counter unavailable | Fail closed, offer sample mode |
| Concurrent attempts / restart | Global quota cap remains enforced |
| Keyboard/mobile | Focus, labels, navigation and review usable |
| Build and setup | Fresh setup reproducible from README; secrets excluded |

Use unit tests for money and matching (Vitest), pytest with mocked provider, plus browser smoke workflow manually or with Playwright if time permits. Add one actual provider smoke test manually; do not make paid requests part of routine CI. Record exact commands/results. If tooling is missing, install only approved dependencies or document blocker.

## Scope cuts in order
Drop P2, charts, catalog page (retain catalog selection), queue search, resizable panels and nonessential visual polish. Do not drop truthful mode labels, validation, safety, CSV or core sample workflow. If genuine extraction cannot be completed within scope, publish the prototype with honest limits and record the open P0 before calling the project finished.

## Backend integration review gate

Review local app smoke evidence and the remaining public release decisions. The release gate requires durable shared quotas, an approved deployment, and a hosted smoke test. Complete these only after owner approval.

## Milestone 3A — Durable quota and deployment readiness

1. Add atomic Upstash rolling-window reservations, separate visitor and attempt accounting, and a loopback-only path for exercising the public quota policy. Keep remote extraction and both deployment flags disabled.
2. Test the Lua script and API with concurrent clients, new backend instances, expiry boundaries, quota failures, and retry accounting. Run a bounded managed Redis smoke test with unique expiring keys and no inference.
3. Prepare Cloudflare Pages and backend deployment configuration. Railway replaced Render before publication. Stop at deployment-readiness review. Before release, verify the trusted edge identity and bot controls, prevent direct origin bypass, and obtain owner approval.

## Milestone 3B — Public release hardening

Use a live-route-only Turnstile widget, verify Siteverify results server-side, and bind hosted visitors to the Pages edge with a signed request. Reject duplicate challenge admissions atomically with the quota reservation. Test invalid challenges, concurrency, spoofed identity, CORS, anonymous release gates and independent sample mode. Audit intended release files and stop before deployment.

## Public deployment — complete

Cloudflare Pages and Railway serve the released demo. The owner verified the end-to-end Gemini review workflow, signed ingress, Turnstile and hosted quota rejection. Detailed evidence and the hosted `Retry-After` limitation are in the [release closeout](05-PROGRESS.md#hosted-release-closeout--2026-12-11).
