# 05 — Development progress

Last updated: 2026-12-09 (hosted provider validation; no application implementation).

## Status
- [x] Product scope, UI/UX and architecture documented.
- [x] Cloudflare token authentication, batched embeddings and semantic similarity smoke test.
- [x] Groq text generation and structured output smoke tests (strict output passed after retry); organization limits inspected.
- [x] Gemini account free-tier limits inspected; actual PDF extraction smoke test passed.
- [x] Specifications updated for hosted live goal.
- [ ] Milestone 1 frontend implementation and visual review.
- [ ] Milestone 2 application-integrated extraction and tests.
- [ ] Public deployment, quota controls and hosted smoke test.
- [ ] Release assets and owner approval.

## Decisions / pending
- Baseline Gemini 3.5 Flash Lite for DocFlow; no OCR service, embeddings or Groq dependency for its v1.
- Cloudflare embeddings and Groq text generation for future applications as needed.
- Sample-first frontend; public live extraction restricted to bundled synthetic PDF IDs. Local synthetic upload remains available when configured.
- FastAPI managed hosting is provisional; Render candidate, Cloudflare Pages frontend candidate. Durable quota store choice and release configuration pending. No billing or provisioning without approval.
- No Supabase application database; no persistent invoice data. Proposed demo limits 5 MB, 3 pages, GBP only. Working name not trademark-checked.

## Session log — 2026-12-09
- User ran hosted provider tests from Ubuntu terminal. Cloudflare: 3 vectors of 384 dimensions; semantic top two relevant (0.7951, 0.6870). Groq: text 227 tokens, structured success 492 tokens after `json_validate_failed` (quoted total). Gemini: one digital synthetic PDF, correct header fields and 2/2 line items, 8.97 s, 563 input + 210 output = 773 tokens.
- Evidence: user-shared terminal output and account screenshots. Not tests of app code or production deployment. See 06-AI-PROVIDERS.md for details.
- Updated requirements, UI modes, architecture, implementation plan, agent instructions and README; original spec archive preserved.
- Unknowns: scanned/handwritten and complex layouts, actual hosted endpoint and safeguards, account-specific project limits where applicable, token budget behavior, privacy review. No rights to employer assets assumed.

## Next task
Initialize a new independent repository, copy this pack, implement Milestone 1 only. Stop at frontend review gate; no provisioning or paid calls.

## Session log template
### YYYY-MM-DD — milestone / task
- Scope:
- Changes / files:
- Verification commands and actual results:
- Decisions and rationale:
- Blockers / known limitations:
- Next task:
