# Deployment and operations

## Reproduce the bundled samples

From `frontend/`, run `node scripts/generate-samples.mjs` with Google Chrome installed. Set `CHROME` to use a different Chrome executable. The PDF tests compare the generated source text and page counts with the extraction fixtures, including the intentional discrepancy.

## Durable quota verification

Set `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and a stable `QUOTA_VISITOR_SECRET` of at least 32 bytes in the ignored `backend/.env`. Generate the secret with `python3 -c "import secrets; print(secrets.token_hex(32))"`. Keep the same secret, quota configuration, and database across instances. Rotating the secret changes visitor buckets, while the application-wide counter keeps its history.

`PUBLIC_LIVE_ENABLED=true` selects the public quota policy **only for loopback verification**. Combined with `LIVE_EXTRACTION_ENABLED=true`, the loopback app uses the production quota namespace and sends genuine Gemini requests. The isolated managed test below uses neither that namespace nor Gemini. Leave both flags false in the hosted configuration.

| Backend variable | Default and purpose |
| --- | --- |
| `PUBLIC_GLOBAL_DAILY_ATTEMPTS` | 50 Gemini attempts in a rolling 24 hours |
| `PUBLIC_GLOBAL_MINUTE_ATTEMPTS` | 5 Gemini attempts in a rolling minute |
| `PUBLIC_VISITOR_DAILY_REQUESTS` | 5 admitted extraction requests per visitor in a rolling 24 hours |
| `PUBLIC_PROVIDER_RETRIES` | 1 retry on a retryable Gemini 5xx. Set to 0 to disable. |
| `REDIS_TIMEOUT_SECONDS` | 3 seconds per Redis reservation, configurable from 1 to 5 |
| `FRONTEND_ORIGIN` | Empty. Set to the exact HTTPS Pages origin for hosted CORS. |

Install `redis-server` and `redis-cli` to include local Lua integration tests in `python -m pytest -q`. They use a temporary Unix socket and can also use executables specified by `DOCFLOW_REDIS_SERVER` and `DOCFLOW_REDIS_CLI`. Routine tests avoid the managed service. To run the isolated managed smoke test, configure the Upstash credentials and run from the activated environment in `backend/`.

```bash
RUN_MANAGED_QUOTA_SMOKE=1 python -m pytest -q tests/test_managed_quota.py
```

The managed test uses a fresh, random namespace, at most three admitted attempt reservations, 30-second rolling quota keys and a replay key that expires after 310 seconds. It issues neither Gemini calls nor deletion commands.

## Local Turnstile verification

For a loopback UI test, set `VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA` in the ignored `frontend/.env.local` and `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA` in the ignored `backend/.env`. Restart Vite and FastAPI and use the Live AI review flow. These are public Cloudflare dummy credentials. The dummy Siteverify response has a fixed test hostname and omits the action. Hosted requests require real widget credentials and exact validation of hostname, action and token age. Leave both entries blank for ordinary loopback testing without Turnstile. [Cloudflare test credentials](https://developers.cloudflare.com/turnstile/troubleshooting/testing/)

A challenge is consumed after submission. On failure or expiry the Live AI view requires a fresh token. Sample mode loads neither the widget nor the backend. The backend verifies the signed ingress and Siteverify response before reserving quota or calling Gemini. A short-lived Redis token digest blocks concurrent reuse across instances without storing the token.

## Deployment preparation

The repository includes deployment configuration for Cloudflare Pages and Render. Keep `EDGE_LIVE_ENABLED`, `PUBLIC_EDGE_ENABLED`, `PUBLIC_LIVE_ENABLED` and `LIVE_EXTRACTION_ENABLED` false through initial hosted verification. Use a separately approved, access-restricted environment for any positive hosted Gemini smoke test before granting anonymous access.

### Cloudflare Pages

| Setting | Value |
| --- | --- |
| Project root | `frontend` |
| Build environment | Node 24 via `NODE_VERSION=24` |
| Build command | `npm ci && npm run build` |
| Output directory | `dist` |
| Start command | Managed static hosting and Pages Functions |
| Smoke paths | `/`, `/documents/discrepancy`, `/api/extract` (503 with extraction disabled) |

Use Pages Git integration or the owner-approved Pages build flow that compiles `frontend/functions`. Keep the default SPA fallback. `_routes.json` scopes Function execution to `/api/extract`; sample routes and assets are served statically. Configure these Pages variables and runtime bindings:

- `VITE_TURNSTILE_SITE_KEY` — the production widget's public site key. Configure the widget for the exact deployed frontend hostname. The application uses action `live_extract`.
- `VITE_API_ORIGIN` — unset for hosted builds. The browser uses the same-origin Pages Function.
- `FRONTEND_ORIGIN` — exact production HTTPS Pages origin, without a trailing slash, and identical to Render's value.
- `RENDER_API_ORIGIN` — exact HTTPS Render origin without a trailing slash or path.
- `EDGE_ORIGIN_SECRET` — a runtime secret shared only by Pages and Render. Generate independently of `QUOTA_VISITOR_SECRET`.
- `EDGE_LIVE_ENABLED=false` — keeps the Pages extraction ingress closed.

### Render

Use the [root Blueprint](../render.yaml) for a free FastAPI service in Frankfurt, with manual deployments. Keep the build context at repository root so the bundled PDFs are available. Runtime `PYTHON_VERSION=3.13.18`. Health check path `/health` reports service liveness independently of Redis, Turnstile, and Gemini.

```bash
# Build
python -m pip install -r backend/requirements.txt

# Start
python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port "$PORT" --workers 1 --no-proxy-headers --no-access-log
```

Set the following server-only environment variables in Render:

- `GEMINI_MODEL=gemini-3.5-flash-lite` and `GEMINI_API_KEY`.
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and `QUOTA_VISITOR_SECRET`. Use the approved Frankfurt Redis and the same quota configuration on each instance.
- `TURNSTILE_SECRET_KEY` — the real secret paired with the production Pages site key.
- `EDGE_ORIGIN_SECRET` and `FRONTEND_ORIGIN` — match Pages exactly.
- `PUBLIC_EDGE_ENABLED=false`, `PUBLIC_LIVE_ENABLED=false` and `LIVE_EXTRACTION_ENABLED=false` until approval. The quota and timeout variables above are optional overrides.

**Trusted ingress and CORS.** Render's proxy guide requires verified forwarding trust. Uvicorn runs with `--no-proxy-headers`, and FastAPI ignores inbound `Forwarded`, `X-Forwarded-For`, and Cloudflare identity headers. The Pages Function rejects Worker subrequests and signs the Cloudflare-established visitor IP, timestamp, exact origin, method, path, and body. Render accepts the proof for 30 seconds and checks the runtime hostname when Render supplies it. Direct requests to the Render extraction endpoint require this proof even with the correct CORS origin. CORS allows the exact configured frontend origin, GET and POST, and exposes `Retry-After`, without credentials. Visitor quotas use HMAC-based network identifiers. Shared networks can share limits and IP changes can alter the bucket. Global attempts remain shared. [Render proxy guidance](https://render.com/articles/fastapi-production-best-practices) · [Cloudflare request headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/)

**Cold starts and gate.** Free Render services can spin down after 15 minutes without traffic. Sample mode remains available while the backend wakes. For an approved hosted test, check `/health` before extraction and verify the real widget's hostname and action, exact-origin CORS, direct-Render bypass rejection, and Cloudflare edge header behavior, including rejecting Worker subrequests. Check shared quota retention, provider limits and data terms, and runtime concurrency before owner approval of anonymous extraction. [Render free service behavior](https://render.com/docs/free)
