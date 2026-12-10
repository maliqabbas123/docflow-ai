# Deployment and operations

## Production deployment

| Component | Published deployment |
| --- | --- |
| Frontend | [Cloudflare Pages](https://docflow-ai-8wc.pages.dev) |
| Backend | [Railway health endpoint](https://docflow-ai-api-production.up.railway.app/health), EU West (Amsterdam), Docker, Python 3.13.18 |
| Repository | [GitHub](https://github.com/maliqabbas123/docflow-ai), access subject to repository permissions |
| Live extraction | Google Gemini through HMAC-signed Pages ingress, Turnstile and Upstash Redis |

Public visitors can use the production frontend without authentication. The temporary production Cloudflare Access gate was removed after hosted verification. Preview Access protection remains in place. See the [release evidence](05-PROGRESS.md#hosted-release-closeout--2026-12-11).

## Reproduce the bundled samples

From `frontend/`, run `node scripts/generate-samples.mjs` with Google Chrome installed. Set `CHROME` to use a different Chrome executable. The PDF tests compare the generated source text and page counts with the extraction fixtures, including the intentional discrepancy.

## Durable quota verification

Set `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and a stable `QUOTA_VISITOR_SECRET` of at least 32 bytes in the ignored `backend/.env`. Generate the secret with `python3 -c "import secrets; print(secrets.token_hex(32))"`. Keep the same secret, quota configuration, and database across instances. Rotating the secret changes visitor buckets, while the application-wide counter keeps its history.

On loopback, `PUBLIC_LIVE_ENABLED=true` selects the durable public quota policy for verification. Combined with `LIVE_EXTRACTION_ENABLED=true`, the loopback app uses the production quota namespace and sends genuine Gemini requests. The isolated managed test below uses neither that namespace nor Gemini. For general local use, leave `PUBLIC_LIVE_ENABLED=false`.

| Backend variable | Production value or purpose |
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

## Deployment configuration

The production service explicitly enables Live AI. The repository defaults leave extraction off for fresh deployments. Use an approved access-restricted preview for pre-release live checks and preserve preview protection.

### Cloudflare Pages

| Setting | Value |
| --- | --- |
| Project root | `frontend` |
| Build environment | Node 24 via `NODE_VERSION=24` |
| Build command | `npm ci && npm run build` |
| Output directory | `dist` |
| Start command | Managed static hosting and Pages Functions |
| Smoke paths | `/`, `/documents/discrepancy`, `/api/extract` (POST, verified challenge required) |

Use Pages Git integration or the owner-approved Pages build flow that compiles `frontend/functions`. Keep the default SPA fallback. `_routes.json` scopes Function execution to `/api/extract`; sample routes and assets are served statically. Configure these Pages variables and runtime bindings:

- `VITE_TURNSTILE_SITE_KEY` — the production widget's public site key. Configure the widget for the exact deployed frontend hostname. The application uses action `live_extract`.
- `VITE_API_ORIGIN` — unset for hosted builds. The browser uses the same-origin Pages Function.
- `FRONTEND_ORIGIN` — exact production HTTPS Pages origin, without a trailing slash, and identical to Railway's value.
- `BACKEND_API_ORIGIN` — exact HTTPS Railway origin without a trailing slash or path.
- `EDGE_ORIGIN_SECRET` — a runtime secret shared only by Pages and Railway. Generate independently of `QUOTA_VISITOR_SECRET`.
- `EDGE_LIVE_ENABLED=true` — production live ingress. Set false to close it while keeping Sample mode available.

### Railway

The production backend uses the existing Railway service linked to the repository. Repository configuration is in [railway.toml](../railway.toml) and the [root Dockerfile](../Dockerfile).

| Dashboard setting | Value |
| --- | --- |
| Source repository and branch | `maliqabbas123/docflow-ai`, `main` |
| Root Directory | Repository root (`/`). The build needs both `backend/` and `frontend/public/samples/`. |
| Railway Config File | `/railway.toml` |
| Region | EU West (Amsterdam) |
| Builder and Dockerfile | Dockerfile builder, root `Dockerfile`. Remove any `RAILWAY_DOCKERFILE_PATH` override pointing elsewhere. |
| Build Command | Clear any custom override. The Dockerfile installs `backend/requirements.txt` on `python:3.13.18-slim`. |
| Start Command | Clear the existing custom command so Railway uses the Dockerfile's `CMD`. |
| Healthcheck Path | `/health` |
| Healthcheck Timeout | `300` seconds |
| Networking | Generate one Railway HTTPS public domain. Leave the target port automatic; the container listens on Railway's injected `PORT`. |
| Replicas | `1` for the initial deployment. The container runs one Uvicorn worker. |

The image starts Uvicorn as a non-root user with the following command. The shell expands the injected port and hands over signals to Uvicorn via `exec`. Local containers fall back to port 8000. [Railway Dockerfiles](https://docs.railway.com/builds/dockerfiles) · [Railway start commands](https://docs.railway.com/builds/build-and-start-commands)

```bash
/usr/local/bin/python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port "${PORT:-8000}" --workers 1 --no-proxy-headers --no-access-log
```

Railway production configuration:

- `LIVE_EXTRACTION_ENABLED=true`, `PUBLIC_LIVE_ENABLED=true`, and `PUBLIC_EDGE_ENABLED=true` enable production live extraction.
- `FRONTEND_ORIGIN=https://docflow-ai-8wc.pages.dev`. The Pages binding is `BACKEND_API_ORIGIN=https://docflow-ai-api-production.up.railway.app`.
- `GEMINI_MODEL=gemini-3.5-flash-lite`. Configure `GEMINI_API_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `QUOTA_VISITOR_SECRET`, `TURNSTILE_SECRET_KEY`, and the shared `EDGE_ORIGIN_SECRET` in the service’s secret settings. The health endpoint is independent of them.
- Railway supplies `PORT`, `RAILWAY_ENVIRONMENT_ID` and, when public networking is configured, `RAILWAY_PUBLIC_DOMAIN`. Leave those platform-supplied variables alone. The Python version is pinned by the Dockerfile.

**Trusted ingress and CORS.** The backend restricts hosted requests to the Railway public hostname. The special `healthcheck.railway.app` Host is accepted only for `GET /health`, including before a public domain is configured. The endpoint reports app liveness independently of Redis, Turnstile, and Gemini. Uvicorn ignores forwarded headers. The Pages Function rejects Worker subrequests and signs the Cloudflare-established visitor IP, timestamp, exact origin, method, path, and body. FastAPI requires that signature for hosted extraction, then checks Turnstile and shared quotas. CORS keeps the exact Pages origin and exposes `Retry-After`. [Railway healthchecks](https://docs.railway.com/deployments/healthchecks) · [Railway system variables](https://docs.railway.com/variables/reference)

## Compatibility and operating limits

The Pages Function uses `redirect: "manual"` with explicit rejection of upstream 3xx responses. With compatibility date `2025-01-01`, `redirect: "error"` otherwise requires `fetch_redirect_error` and failed before sending a request to Railway. The fixed route was verified in local workerd and by the owner’s hosted Gemini extraction. The `docflow_live_proxy` log emits stage, outcome, and upstream status only. [Cloudflare compatibility flags](https://developers.cloudflare.com/workers/configuration/compatibility-flags/)

Live AI availability depends on Railway trial credits, Gemini availability, Turnstile, and Redis. Backend cold starts can delay a request. Sample mode is served from Pages and runs without those services. Hosted daily quota rejection and frontend retry protection passed. The hosted `Retry-After` header was not separately verified. [Railway trial](https://docs.railway.com/pricing/free-trial) · [Railway cold starts](https://docs.railway.com/deployments/serverless)
