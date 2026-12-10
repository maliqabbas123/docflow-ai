# DocFlow AI

**[Open the live demo](https://docflow-ai-8wc.pages.dev)**

Invoice data often needs checking before it can be used downstream. DocFlow AI puts a source PDF beside its extracted fields so a reviewer can catch discrepancies, correct values, match products, and export an approved CSV. The demo uses three original synthetic invoices and a synthetic product catalog.

| Mode | What you can try |
| --- | --- |
| **Sample** | Open **Review extraction discrepancy**. The PDF shows **£600.00** and the simulated fixture shows **£620.00**. Correct the amount, approve the draft, and export the CSV. This mode runs in the browser without an account, backend, or AI call. |
| **Live AI** | Open a bundled invoice and choose **Live AI extraction**. Gemini reads the PDF and returns a separate live draft for validation, catalog matching, approval, and CSV export. A failed live request leaves any existing draft available. |

## How it works

- **Frontend.** React, TypeScript, Vite, Tailwind CSS, and PDF.js on Cloudflare Pages. Both modes share the review workflow, including arithmetic checks, exact SKU and fuzzy catalog matching, and manual resolution of unmatched lines.
- **Backend.** FastAPI and Pydantic on Railway in EU West (Amsterdam), running Docker with Python 3.13.18. Google Gemini returns structured invoice data for an allowlisted sample ID.
- **Public safeguards.** A Cloudflare Pages Function signs extraction requests with HMAC. FastAPI verifies the signature and the Cloudflare Turnstile challenge before reserving capacity in Upstash Redis. Production allows 50 Gemini attempts per rolling 24 hours, 5 per rolling minute, and 5 admitted extraction requests per visitor per rolling 24 hours, with at most 1 automatic provider retry.

[Architecture](docs/03-ARCHITECTURE.md) · [Deployment and operations](docs/07-DEPLOYMENT.md) · [Hosted verification and development log](docs/05-PROGRESS.md)

## Run locally

Use Node.js 24 and npm. Sample mode runs in the browser without credentials, a backend, or third-party services.

```bash
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173` to use Sample mode.

### Optional local Live AI

Use Python 3.13.18 and uv in a second terminal.

```bash
cd backend
uv venv --python 3.13.18 .venv
source .venv/bin/activate
uv pip install -r requirements.txt
cp .env.example .env
```

Set `GEMINI_API_KEY` and `LIVE_EXTRACTION_ENABLED=true` in the ignored `backend/.env`. Leave `PUBLIC_LIVE_ENABLED` and `PUBLIC_EDGE_ENABLED` false for ordinary local use. The default model is `gemini-3.5-flash-lite`.

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1 --no-proxy-headers --env-file .env --no-access-log
```

Open a sample and choose **Live AI extraction**. The local backend sends the bundled PDF to Gemini. See the [operations guide](docs/07-DEPLOYMENT.md#local-turnstile-verification) for optional loopback Turnstile testing.

## Limits

This is a portfolio demo for bundled synthetic GBP invoices. Drafts and approvals use browser-tab storage and survive refresh in that tab. Live AI availability depends on Railway trial credits, Gemini availability, and the configured quotas. Backend cold starts can delay a request. Hosted quota rejection and frontend retry protection were verified. The hosted `Retry-After` header was not separately checked. [Railway trial](https://docs.railway.com/pricing/free-trial) · [Railway cold starts](https://docs.railway.com/deployments/serverless)

## Checks

From `frontend/`:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

From `backend/` with its virtual environment active:

```bash
uv pip install -r requirements-dev.txt
python -m pytest -q
```

Routine backend tests mock Gemini. Install `redis-server` and `redis-cli` to include the isolated Redis integration tests. See the [deployment guide](docs/07-DEPLOYMENT.md) for environment variables, managed smoke tests, and hosting commands. The historical verification results are in the [development log](docs/05-PROGRESS.md).
