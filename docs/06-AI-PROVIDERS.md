# 06 — Shared AI provider baseline

Recorded 2026-12-09 from user-run smoke tests and dashboard screenshots. These historical standalone tests are separate from the [hosted DocFlow verification](05-PROGRESS.md#hosted-release-closeout--2026-12-11). Limits can change; verify project-specific quota before deployment. Keep accounts free-tier; no paid billing without approval.

| Capability | Model | Observed test | Usage limits observed |
|---|---|---|---|
| Hosted embeddings | Cloudflare `@cf/baai/bge-small-en-v1.5` | 3 batch vectors, 384 dimensions; query returned relevant documents at ranks 1 and 2 (0.7951, 0.6870) | Account usage not measured; published free allowance previously researched as 10,000 neurons/day, recheck |
| Text / structured output | Groq `openai/gpt-oss-20b` | Text: 227 tokens, 148 ms completion; strict JSON failed on numeric string, retry passed with explicit numeric instructions, temperature 0, 492 tokens, 224 ms completion | Organization: 30 RPM, 1,000 RPD, 8,000 TPM, 200,000 TPD; project limits may be lower |
| PDF extraction | Gemini `gemini-3.5-flash-lite` | Real single-page digital synthetic PDF, all header fields and both line items correct; 8.97 s end-to-end, 563 input (31 text + 532 image), 210 output, 773 total | Project Free tier: 15 RPM, 250,000 TPM, 500 RPD |

Gemini expected and observed: INV-2026-0042, Northwood Commercial Supplies, 2026-12-08, GBP, Oak Flooring 4 × 80 = 320, Installation Kit 3 × 60 = 180, subtotal 500, tax 100, total 600. PDF submitted as inline base64 via `v1beta/models/gemini-3.5-flash-lite:generateContent`; `responseMimeType: application/json`, `responseJsonSchema`, temperature 0, maxOutputTokens 2048. Structured output does not guarantee correct facts. Use nullable extraction fields when absent, validate numeric types and convert to integer minor units with explicit rounding. Never invent confidence scores. Groq tool calling and alternate models not tested.

## Historical provider configuration (placeholders only)
```env
EMBEDDING_PROVIDER=cloudflare
EMBEDDING_MODEL=@cf/baai/bge-small-en-v1.5
EMBEDDING_DIMENSIONS=384
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_API_TOKEN=
LLM_PROVIDER=groq
LLM_MODEL=openai/gpt-oss-20b
GROQ_API_KEY=
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
LIVE_EXTRACTION_ENABLED=false
PUBLIC_LIVE_ENABLED=false
```
Each app includes only the settings it uses. DocFlow needs Gemini only; exact/fuzzy catalog matching is deterministic. Local inference optional for development, never a prerequisite for hosted visitors. Do not create a shared gateway or additional provider adapters until a project needs them. Never put secrets in browser code or commit `.env`. Cache unchanged embeddings by model/version and content hash; never mix embedding models in a vector index. Use bounded retries and application-side validation; track token usage including reasoning and retries. Do not silently downgrade live results to mock fixtures.

## Official documentation
- https://developers.cloudflare.com/workers-ai/models/bge-small-en-v1.5/
- https://developers.cloudflare.com/workers-ai/platform/pricing/
- https://console.groq.com/docs/rate-limits
- https://console.groq.com/docs/structured-outputs
- https://ai.google.dev/gemini-api/docs/document-processing
- https://ai.google.dev/gemini-api/docs/structured-output
- https://ai.google.dev/gemini-api/docs/pricing
- https://ai.google.dev/gemini-api/docs/rate-limits
