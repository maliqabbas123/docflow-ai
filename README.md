# DocFlow AI (planning-stage repository)

Independent portfolio demonstration of invoice extraction, validation, catalog matching and human review. Intended for business and technical audiences. Not a production service and not affiliated with any employer or extraction provider.

## Current status
This package contains specifications only. No application code, live demo or passing application tests are included yet. Standalone hosted provider smoke tests have passed (see docs/06-AI-PROVIDERS.md). See `docs/05-PROGRESS.md`.

## Planned demo modes
- **Sample:** fictional invoices and deterministic simulated extraction; functional review, matching, validation and CSV export planned; no API key needed.
- **Live:** genuine Gemini PDF extraction; local development accepts synthetic PDFs, and the public release targets live extraction of bundled synthetic samples selected by ID. Arbitrary public uploads are excluded. Public live mode is gated on deployment approval, privacy review and enforceable quota controls; sample mode remains available independently.

## Repository guide
Start with `AGENTS.md`, then `docs/01-REQUIREMENTS.md`, `02-UI-UX.md`, `03-ARCHITECTURE.md`, `04-IMPLEMENTATION-PLAN.md` `05-PROGRESS.md` and `06-AI-PROVIDERS.md` in the docs directory. Coding agents must record actual verification results.

## Setup and testing
Pending implementation. Add exact verified installation, run, environment and test commands here once available. Do not commit secrets or claim unverified functionality.

## Documentation references
- https://developers.openai.com/cookbook/examples/codex/iterating-development-workflows-with-codex
- https://developers.openai.com/cookbook/articles/codex_exec_plans
- Provider and UI references are recorded in the architecture and UI/UX specifications.
