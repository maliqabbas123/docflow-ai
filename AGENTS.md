# DocFlow AI — agent instructions

## Mission
Build an independently implemented, commercially credible invoice intelligence portfolio demo. The total DocFlow implementation target is two focused development days; the overall portfolio target is seven days and PKR 0–3,000. Favor a complete, tested workflow over extra features. This is not a production SaaS.

## Read before changing code
- `docs/01-REQUIREMENTS.md`: scope and acceptance criteria.
- `docs/02-UI-UX.md`: visual and interaction contract.
- `docs/03-ARCHITECTURE.md`: proposed technical decisions and API contract.
- `docs/04-IMPLEMENTATION-PLAN.md`: milestone order and tests.
- `docs/05-PROGRESS.md`: current state and next task.
- `docs/06-AI-PROVIDERS.md`: verified hosted inference models, observed quotas and failure handling.
- `README.md`: public-facing setup and limitations; update as implementation changes.

Read relevant sections only after the initial orientation. If documents conflict, flag the conflict instead of silently expanding scope. Owner approval is needed for a new paid service, persistent backend, public live deployment or expansion beyond bundled synthetic inputs, major stack change or new feature outside P0. Treat proposed choices as defaults, not irreversible decisions.

## Implementation rules
- Build only original code or dependencies/assets with appropriate reuse rights. Never copy employer repositories, internal documentation, credentials or customer data into this project or agent prompts.
- Synthetic documents and catalog only. Sample extraction uses deterministic fixtures labelled as such; live extraction uses the actual provider and is separately identified. Never silently substitute fixtures for a failed live call.
- Do not fabricate confidence, performance metrics, test results or functionality. Similarity scores are heuristic, not probabilities.
- Keep API keys server-side; ignore `.env` files; use `.env.example` with placeholders. Do not log or retain PDF bytes or extracted sensitive content. Public live inference is an explicit release goal, restricted initially to allowlisted bundled synthetic PDFs; keep it disabled until the release safety gate passes. Never expose arbitrary public uploads or a paid endpoint by default.
- Prefer existing dependencies and straightforward modules. No user auth, billing, queue service, application database, cloud object storage or LangGraph unless scope changes explicitly. A minimal durable quota counter is permitted only for public live inference after owner approval; no invoice persistence.
- Use typed contracts, accessible controls, meaningful error states, responsive layouts, integer minor units for monetary calculations, and reproducible fixtures.
- Make small reviewable changes. Do not overwrite unrelated files or run destructive commands. Do not deploy, push, or incur charges without owner permission.

## Completion protocol
For each milestone, run available lint, typecheck, tests and build as appropriate; report commands and actual results, including failures or tests not run. Update progress with changed files, outcomes, decisions and next task. Update docs when an agreed decision changes. Ask for a human review at the frontend milestone and before publication. Do not claim completion without evidence.
