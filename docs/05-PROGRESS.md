# 05 — Development progress

Last updated: 2026-12-11 (hosted release and development closeout).

## Status
- [x] Product scope, UI/UX and architecture documented.
- [x] Cloudflare token authentication, batched embeddings and semantic similarity smoke test.
- [x] Groq text generation and structured output smoke tests (strict output passed after retry); organization limits inspected.
- [x] Gemini account free-tier limits inspected; actual PDF extraction smoke test passed.
- [x] Specifications updated for hosted live goal.
- [x] Milestone 1 frontend implementation.
- [x] Owner frontend visual review approved.
- [x] Milestone 2 local application-integrated extraction and tests.
- [x] Owner backend integration review approved.
- [x] Milestone 3A durable quota implementation, local Redis verification and deployment configuration.
- [x] Managed Upstash smoke test and Milestone 3A owner approval.
- [x] Milestone 3B public release hardening and local verification.
- [x] Public deployment, hosted verification and unauthenticated frontend access.
- [x] Development phase closed. Portfolio presentation is deferred.

## Release decisions
- Baseline Gemini 3.5 Flash Lite for DocFlow; no OCR service, embeddings or Groq dependency for its v1.
- Cloudflare embeddings and Groq text generation for future applications as needed.
- Sample-first frontend; public live extraction restricted to bundled synthetic PDF IDs. Local extraction also uses bundled IDs. Local synthetic upload is deferred.
- Cloudflare Pages and Railway EU West (Amsterdam) serve production. Upstash Redis enforces the shared live quotas. No billing, new provisioning or deployment without approval.
- No Supabase application database; no persistent invoice data. Demo limits are 5 MiB, 3 pages and GBP. Working name not trademark-checked.

## Session log — 2026-12-09
- User ran hosted provider tests from Ubuntu terminal. Cloudflare: 3 vectors of 384 dimensions; semantic top two relevant (0.7951, 0.6870). Groq: text 227 tokens, structured success 492 tokens after `json_validate_failed` (quoted total). Gemini: one digital synthetic PDF, correct header fields and 2/2 line items, 8.97 s, 563 input + 210 output = 773 tokens.
- Evidence: user-shared terminal output and account screenshots. Not tests of app code or production deployment. See 06-AI-PROVIDERS.md for details.
- Updated requirements, UI modes, architecture, implementation plan, agent instructions and README; original spec archive preserved.
- Unknowns: scanned/handwritten and complex layouts, actual hosted endpoint and safeguards, account-specific project limits where applicable, token budget behavior, privacy review. No rights to employer assets assumed.

## Session log — 2026-12-09 — Milestone 1

- Updated the requirements, UI/UX, architecture and implementation plan with the approved scenario, queue, extraction contract, session and future public live scope decisions before coding.
- Added the React, Vite and TypeScript app in `frontend/`, with a populated Documents queue, responsive PDF review workspace, three original invoice assets and fixtures, and 18 original catalog products. A typed async extraction service seeds the simulated results. The discrepancy PDF prints £600.00 while the fixture deliberately reports £620.00.
- Added live arithmetic validation, manual catalog selection and acknowledgement, approval and CSV export, versioned draft persistence, checkpoint revalidation, and demo reset. Invalid raw input stays in the draft. Money uses integer pence with half-up line rounding for quantities with up to three decimal places.
- Verified `npm ci --no-audit --no-fund --cache /tmp/docflow-npm` with Node 24.22.2 and npm 11.19.1. An earlier sandboxed install failed on esbuild's process check. The clean install succeeded outside that restriction, with npm warnings about ESLint 9 support status and esbuild's install-script approval tracking.
- Ran `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` from `frontend/`. All passed. Vitest ran 14 tests across two files, including machine-checked PDF source values, discrepancy correction, matching, approval and CSV, and session restore. The production build contains the matching local PDF.js worker and all three bundled PDFs.
- Generated assets with `node scripts/generate-samples.mjs`. Rendered all four PDF pages with Poppler for visual inspection and checked page counts and text with `pdfinfo` and `pdftotext`.
- Chrome 157 walkthrough via DevTools on `npm run dev` and the production Vite preview passed. At 1440px and 390px, checked fresh direct links, populated queue and status filters, sidebar toggle, PDF rendering and selectable text, paging, zoom, retry, validation focus, keyboard tabs and dialog, both unmatched actions, approval, CSV download, raw draft recovery, restored approval revalidation, and reset. Observed no external HTTP requests or uncaught exceptions. Screenshots are in `docs/screenshots/`. Browser verification covered Chrome and keyboard interaction.
- Known limits are sample-only extraction, GBP with simple invoice totals, and per-tab storage. Overview, queue text search, and the standalone catalog page are deferred. Hosted extraction, deployment and publication review are outstanding.

## Session log — 2026-12-09 — Milestone 2

- Recorded owner-approved local bundled-ID scope and the public release gate in requirements, UI/UX, architecture and the implementation plan before implementation. Used the verified REST endpoint through HTTPX to make request deadlines and retry accounting explicit.
- Added the FastAPI app in `backend/` with health, sample listing, and extraction. It resolves the existing bundled PDFs, checks size and page count, validates structured results with Pydantic, preserves missing values, and stays disabled by default. Public mode fails closed even when its flag is set. The local single-worker limiter reserves an attempt before each provider send and counts failures and retries.
- Extended the existing frontend extraction contract and review workflow. Live results have independent drafts with provenance and guarded reruns. Failed requests keep the prior live draft available. Sample drafts and approvals are independent of the backend. Vite proxies the local API from dev and preview.
- Installed and tested with Python 3.14.4. Ran `python -m pytest -q` in `backend/`: 38 passed using HTTPX mock transport, including malformed inputs and responses, missing values, concurrency, timeouts, retries, provider and local quotas, PDF rejection, and public fail-closed behavior. The sandboxed FastAPI test run stalled on local socket restrictions, so the completed suite ran outside the restriction. Starlette emitted a test-client deprecation warning for its HTTPX compatibility path.
- Ran `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` from `frontend/`. All passed. Vitest ran 20 tests across three files, including all 14 Milestone 1 tests.
- Verified the production Vite preview and local FastAPI over HTTP in Chrome 157 with a mocked Gemini transport. At 1440px and 390px, checked processing and duplicate suppression, live validation and approval, CSV download, rerun confirmation, quota failure preserving edits, explicit retry, previous-live labeling on reload, and sample review and approval with the backend stopped. No off-origin browser HTTP requests or uncaught exceptions were observed.
- Ran controlled application smoke testing through FastAPI's local ASGI client using the configured Gemini key, with a one-attempt cap per run. The first schema was rejected by the provider. A metadata request confirmed the key and model, then the simplified nullable schema returned HTTP 200 with `mode: live`, the source's £600.00 total, invoice number OM-2061, and two line items. These results are separate from the standalone baseline and the mocked browser run.
- Outstanding: owner backend integration review, durable cross-instance quota design implementation and verification, public deployment approval, hosted smoke test, and release materials. Local quota state resets on restart. Local upload is deferred and arbitrary public uploads remain out of scope.

## Session log — 2026-12-09 — Milestone 3A

- Upstash REST EVAL supplies atomic rolling-window reservations with Redis time. The stable application key holds Gemini attempts and per-visitor keys hold admitted extraction requests. Defaults are 50 attempts per rolling 24 hours, five per rolling minute, five requests per visitor per rolling 24 hours, and at most one automatic retry. Retry attempts consume the application budget. Failed or ambiguously acknowledged reservations are never refunded. Durable failures return 503 and quota denials return 429 with a calculated `Retry-After`.
- Added the public-policy configuration, separate from the existing in-process local guard. The quota path is testable on loopback only. Hosted extraction stays blocked. A server-keyed HMAC of the socket peer or IPv6 /64 is stored in quota keys. Origin CORS is exact and forwarded headers are ignored. Future edge identity, direct-origin bypass protection, bot verification, cross-instance concurrency controls and eviction checks are public-release blockers.
- Added `render.yaml` and the Pages Wrangler configuration. Parsed and checked YAML/TOML locally, including the Frankfurt region, free plan, disabled auto-deploy and extraction flags, and secret placeholders. The frontend build contains no server credential identifiers or configured secrets. No hosting changes were made.
- Ran `python -m pytest -q` with Redis 8.0.5 on an isolated temporary Unix socket, using `DOCFLOW_REDIS_SERVER` and `DOCFLOW_REDIS_CLI` to select the binaries. **65 passed, 1 skipped**. Tests covered atomic concurrent reservations, shared state across client and backend lifecycles, independent visitor and application accounting, rolling windows and key expiry, lost acknowledgements, retry budgets, timeout and Redis errors, restrictive CORS, and missing configuration. The managed smoke was the skipped test. Starlette emitted its existing HTTPX test-client deprecation warning.
- Ran `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` from `frontend/`. All passed, with **21 Vitest tests**. Repeated the production Chrome walkthrough with mocked Gemini and loopback FastAPI, including the independent sample workflow after backend shutdown.
- The isolated managed smoke test is ready. This session had neither Upstash environment variables nor an ignored `backend/.env` with credentials, so it made no managed Redis requests. The owner-verified Redis operations are separate from application verification.

### Owner verification and Milestone 3A closure

The owner ran the managed Upstash test using Python 3.13.18 in `backend/.venv`, with dependencies installed through uv. `test_upstash_managed_reservations` passed, **1 passed in 3.10 seconds**. The owner confirmed `backend/.env` is Git-ignored with permissions `600`. Milestone 3A is closed with owner approval.

## Session log — 2026-12-09 — Milestone 3B

- Added a Turnstile widget on the Live AI route only. Submission consumes the displayed token. Expiry, failures, and subsequent requests require a fresh challenge. No Turnstile script is loaded during sample review.
- Added mandatory hosted Siteverify validation for the configured frontend hostname, action `live_extract`, and token age. Missing, invalid and replayed challenges stop before Gemini. Upstash rejects an already admitted token digest atomically with quota reservation, including concurrent Siteverify success across backend instances. Added a bounded five-second Siteverify timeout. Official dummy credentials are accepted only on loopback.
- Added a Pages Function confined to `/api/extract`. It signs the Cloudflare-established visitor, request timestamp, origin and exact request for Render. Render verifies the signature and rejects direct requests with spoofed headers. Uvicorn ignores proxy chains. Hosted CORS uses the exact frontend origin. Added Python 3.13.18 to the repository and Render config. All hosted activation flags default off.
- Ran `python -m pytest -q` from `backend/` using `backend/.venv` on Python 3.13.18 and isolated Redis 8.0.5: **88 passed, 1 opt-in test skipped**. Starlette emitted its existing HTTPX test-client deprecation warning. The suite covers invalid and missing tokens, expiry, hostname/action mismatch, replay and no Gemini calls on challenge rejection, Redis, signed ingress and CORS.
- Ran `RUN_MANAGED_QUOTA_SMOKE=1 .venv/bin/python -m pytest -q tests/test_managed_quota.py`: **1 passed in 3.49 seconds**, including the replay reservation on managed Upstash. The isolated keys expire automatically. No Gemini call was made. The local adapter also accepted Cloudflare's official dummy token through the actual Siteverify endpoint.
- Ran `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`: all passed, **24 frontend tests**. A Chrome walkthrough of a production build with the test site key used a mocked widget and local mocked services to verify token gating, expiry, refresh after quota failure and retry. With FastAPI stopped the sample invoice PDF and approval still worked, with no third-party browser requests.
- Audited eight Git-tracked files and 65 tracked or eligible release files plus both frontend builds for configured secrets, credential-shaped values, non-release generated files and confidential content. None were identified. Checked the three original PDF/fixture pairs and generation source, and verified all four PDF pages carry the synthetic sample label. The ignored `backend/.env` has permissions `600`.
- Updated the specifications, environment examples, README and deployment configuration. Hosting and anonymous extraction remain disabled at this gate.

## GitHub publication preparation

- The owner approved Milestone 3B and authorized preparation for publication. The repository was on `main` with one initial specifications commit and no configured remote. Anonymous extraction remains disabled by the backend and Pages configuration defaults.
- Reviewed the reachable history and candidate tree against configured credentials, common token and key patterns, private contact details, synthetic asset provenance and generated output exclusions. No credential, employer asset or real invoice data was identified in the file contents. The existing Git author metadata includes a personal email address. The owner subsequently approved rewriting the three unpublished commits to use the repository-local GitHub noreply address. The rewrite preserved their trees, names, timestamps and messages.
- Updated the public README and moved release settings to [Deployment and operations](07-DEPLOYMENT.md). Retained the npm lockfile and pinned the installed Python 3.13.18 runtime and test dependency sets. The safe environment examples, original synthetic PDFs, tests, and Render and Pages configs are part of the publication tree.
- Publication regression checks passed: frontend lint, typecheck, 24 Vitest tests and the production build. The backend ran with isolated local Redis on Python 3.13.18: 88 passed and one opt-in managed test skipped. The managed smoke evidence is recorded above. `uv pip check` reported compatible installed packages.
- Publication preparation is local. Remote creation, push, and public deployment are separate steps.

## Railway backend migration

- The owner reported that Render required credit card verification. Railway's initial automatic build succeeded, then its runtime repeatedly reported `python: command not found` and failed the health check.
- Added a root `Dockerfile` based on the official `python:3.13.18-slim` image and replaced the Render Blueprint with `railway.toml`. The image installs the pinned backend requirements, runs Uvicorn as UID/GID 10001 on Railway's injected `PORT`, and retains one worker, `--no-proxy-headers`, and `--no-access-log`. The Docker context allowlist admits the runtime manifest, app modules, and the bundled synthetic PDFs at their existing relative paths.
- The API now recognizes Railway's runtime environment and exact public hostname. The Railway healthcheck hostname is allowed only on `GET /health`. Signed Pages ingress, exact-origin CORS, Turnstile, and shared Upstash quotas remain in place. The Pages Function uses the provider-neutral `BACKEND_API_ORIGIN` binding. All public extraction flags default to disabled.
- Ran frontend lint, typecheck, `npm test` and `npm run build`: all passed, with **24 tests**. Ran `python -m pytest -q` in the Python 3.13.18 backend virtual environment with isolated Redis: **90 passed, one opt-in managed test skipped**. The existing Starlette TestClient deprecation warning remains.
- Ran `docker build --pull -t docflow-ai-backend:railway-check .` successfully. Docker pulled the official slim tag at digest `sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7`.
- Started the built image locally with Railway-style runtime variables and `PORT=9123`. Verified Python 3.13.18, UID/GID 10001, the effective Uvicorn arguments, and all three byte-identical bundled PDFs. `/health` returned HTTP 200 for the Railway probe and configured public Host. The probe Host and an untrusted Host were rejected outside their allowed scope, and public extraction returned HTTP 503. The temporary container was stopped. Hosted Railway and Pages behavior is pending deployment.

## Cloudflare Pages proxy compatibility fix — 2026-12-10

- The owner reported Railway health HTTP 200, direct unsigned extraction HTTP 403, and Pages HTTP 503 `backend_unavailable` with no corresponding Railway request. Pages uses compatibility date `2025-01-01`. Cloudflare documents that `redirect: "error"` rejects before sending an upstream request on dates before 2026-12-22 without `fetch_redirect_error`. [Workers compatibility flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/)
- The Pages Function now uses `redirect: "manual"` and rejects all upstream 3xx responses before forwarding headers or content. It logs only failure stage, a fixed outcome, and upstream status if present. It never emits raw exception details, headers, URLs, or bodies. Existing ingress validation, signing, timeout, upstream response forwarding, Turnstile and quota handling are preserved.
- Wrangler 4.172.1 compiled the original and fixed Pages Functions. Ran both in local workerd 1.20261207.1 at the repository's compatibility date with a mocked upstream. The original produced HTTP 503 and zero upstream requests. With `fetch_redirect_error` enabled as a control, it produced HTTP 200 and one upstream request. With the fix and no flag, upstream HTTP 200 and 429 were forwarded, `Retry-After` was preserved, and HTTP 307 was rejected without a second hop or forwarded `Location`. Sample routing fell back to static assets. Runtime diagnostics for all three upstream responses contained only the three allowed fields.
- Frontend lint, typecheck, `npm test`, and `npm run build` passed, with **34 tests**. The Python 3.13.18 backend regression suite with isolated Redis had **90 passed, one opt-in managed test skipped**. The existing Starlette TestClient warning remains. Hosted verification of this patch is pending an approved deployment.

## Hosted release closeout — 2026-12-11

The owner completed hosted integration testing and public deployment. This closes the development milestones and supersedes the pending release gates recorded in the earlier session logs.

- **Deployment.** [Public frontend](https://docflow-ai-8wc.pages.dev) on Cloudflare Pages, [Railway backend](https://docflow-ai-api-production.up.railway.app/health) in EU West (Amsterdam) using Docker and Python 3.13.18, and [GitHub repository](https://github.com/maliqabbas123/docflow-ai). The owner verified unauthenticated frontend access and backend health HTTP 200. Temporary production Cloudflare Access was removed and preview Access was retained.
- **Genuine extraction.** Gemini processed `orchard-mill-2061.pdf` through the hosted Pages-to-Railway route. The extracted total was £600.00 and matched the source. Both line items and the visible invoice fields matched the source in this check.
- **Security.** Direct unsigned extraction returned HTTP 403. A missing Turnstile challenge returned HTTP 400. Genuine Turnstile verification and HMAC-signed ingress succeeded. Hosted success confirms the Pages runtime compatibility fix described above.
- **Review workflow.** Invoice validation, catalog matching, Live AI approval and CSV export worked. Sample and live drafts remained separate. Drafts and approval status persisted after refresh in the same tab.
- **Quota protection.** Hosted daily quota rejection and frontend retry protection worked. Production limits were restored to 50 Gemini attempts per rolling 24 hours, 5 attempts per rolling minute, 5 admitted requests per visitor per rolling 24 hours, and a maximum of 1 automatic provider retry. The hosted `Retry-After` response header was not separately verified.
- **Documentation closeout checks.** Read-only HTTP requests returned 200 from the frontend and Railway health endpoint. The unauthenticated GitHub URL returned 404, so public repository visibility was not verified. Hosted extraction and quota results above are owner-provided evidence. Checked all nine Markdown files for configured credentials and common credential patterns, verified 19 local references, and ran `git diff --check` successfully. The closeout changed documentation only. Application suites were not rerun.

Live service availability depends on Railway trial credits, possible cold starts and Gemini availability. The app accepts only bundled synthetic PDFs, and draft state is scoped to the browser tab.

## Deferred portfolio presentation

- Updated production screenshots. Existing development screenshots remain in the repository.
- Demonstration and walkthrough videos.
- Portfolio case study.
- Marketing and portfolio publication.

## Session log template
### YYYY-MM-DD — milestone / task
- Scope:
- Changes / files:
- Verification commands and actual results:
- Decisions and rationale:
- Blockers / known limitations:
- Next task:
