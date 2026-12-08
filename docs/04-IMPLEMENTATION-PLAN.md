# 04 — Implementation and testing plan

Status: proposed two-day implementation target. Scope down rather than extend the portfolio deadline. Timeboxes are planning estimates, not promises.

## Milestone 1 — Day 1: sample-first frontend (target 5–7 focused hours)
1. Scaffold frontend and dependencies; document commands. Establish shared types, synthetic catalog, and three original sample PDF/fixture pairs. No external API required.
2. Implement review-first UI, PDF viewing, deterministic amount validation, product matching and correction; approve/export and reset. Add document queue and overview/catalog if time permits.
3. Test pure business rules and demo workflow. Run lint/typecheck/build. Review rendered desktop and mobile screens; owner approves visual direction before polishing secondary screens.

Gate: a fresh browser can load a synthetic PDF, correct a mismatch, choose/acknowledge unmatched product, approve, and export. Sample extraction is labelled; no actual API call.

## Milestone 2 — Day 2: genuine extraction and release preparation (target 5–7 focused hours)
1. Build FastAPI adapter with verified Gemini baseline from 06-AI-PROVIDERS.md, input validation and common response contract. Standalone smoke test already passed; repeat through actual application. Keep live switches off by default. Test with stubbed provider and a real synthetic PDF if key/quota permits.
2. Integrate local live mode and public allowlisted sample-ID live route with identical invoice contract, truthful labels and graceful errors. Verify no secret leakage, no arbitrary public uploads, no fallback impersonating live results. Add durable quota controls before enabling the hosted route.
3. Test, polish and document. Capture screenshots, short walkthrough, architecture diagram and original case study outline. Deploy static sample mode after owner approval; target hosted live synthetic extraction when deployment safety gate passes. If it cannot pass within timebox, ship accurately labelled sample mode and record live hosting as unfinished. Backend remains independently runnable.

Gate: verified real extraction, or clearly recorded blocked status; sample site builds and runs, acceptance criteria checked, publication assets ready. No claim of live functionality if only mocks passed. Hosted live release requires actual remote smoke test, quota/concurrency checks, free-tier and privacy confirmation, and owner approval.

## Test matrix
| Test | Expected |
|---|---|
| Clean sample | Fields and totals consistent; approval possible |
| Bad total | Blocking issue; correct value clears warning |
| Line calculation mismatch | Blocking warning and expected value |
| Missing amount or invoice number | Missing data visible; approval blocked |
| Exact SKU vs fuzzy match | Exact match preferred; deterministic candidates; unresolved below threshold |
| Manual match or explicit unmatched acknowledgement | Review state updated; approval rules apply |
| Edit approved record | Approval invalidated |
| CSV | Correct rows/headers, escaped quotes/commas/newlines, formula injection neutralized |
| Sample reset | Original fixtures restored; no provider call |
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

## Coding agent kickoff prompt
Read AGENTS.md and all docs. Inspect the repository before writing code. Implement Milestone 1 only, using original synthetic data and the sample-first architecture. Do not provision services or call paid APIs. First produce a concise task plan and note conflicts; then implement, run tests and build, and update docs/05-PROGRESS.md with actual results. Stop at the frontend review gate.
