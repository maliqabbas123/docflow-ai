# DocFlow AI

DocFlow AI is an independent invoice review demo. It pairs a source PDF with editable extraction results, checks invoice totals, matches line items to a product catalog, and exports approved records as CSV. All bundled invoices and catalog entries are original synthetic examples.

![Invoice review workspace showing the source PDF beside an extraction discrepancy](docs/screenshots/review-workspace.png)

[Documents queue](docs/screenshots/documents-queue.png) · [Architecture](docs/03-ARCHITECTURE.md) · [Deployment guide](docs/07-DEPLOYMENT.md) · [Development and verification log](docs/05-PROGRESS.md)

## Try the sample workflow

Use Node.js 24 and npm. Sample mode runs in the browser without credentials, a backend, or third-party services.

```bash
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173` and choose **Review extraction discrepancy**. The source PDF prints **£600.00**. The simulated result deliberately shows **£620.00**. Correct the total, approve the invoice, and download the CSV. The other samples demonstrate standard invoice review and a multi-page invoice with an unmatched product.

## Run genuine Gemini extraction locally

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

In the browser, open a sample and choose **Live AI extraction**. FastAPI sends that bundled PDF to Gemini and opens the genuine result in a separate draft. Sample results come from deterministic fixtures. Live results come from the provider and retain their own label and review state. If a live request fails, the app reports the failure and preserves any previous draft.

**Anonymous public extraction is disabled by default.** The prepared hosted path uses Cloudflare Pages and a Railway backend built from the root Dockerfile. Turnstile, signed ingress, and shared Upstash quotas protect live requests. Initial hosted verification and approval are required before enabling anonymous access. The demo accepts only bundled invoice IDs. Review supports simple GBP invoices, and drafts are scoped to the browser tab.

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
