import asyncio
from contextlib import asynccontextmanager
from ipaddress import ip_address
from urllib.parse import urlsplit

import httpx
from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import ValidationError
from starlette.types import ASGIApp, Receive, Scope, Send

from .config import Settings
from .durable_quota import DurableQuota, quota_unavailable
from .edge import verified_visitor
from .turnstile import TEST_SECRETS, challenge_unavailable, verify_challenge
from .extraction import SAMPLES, ExtractionError, gemini_extract, load_pdf
from .quota import LocalQuota
from .schemas import ExtractRequest, ExtractionResult

MAX_REQUEST_BYTES = 4096


class RailwayHostMiddleware:
    def __init__(self, app: ASGIApp, public_hostname: str):
        public_hosts = [public_hostname] if public_hostname else []
        self.public = TrustedHostMiddleware(app, allowed_hosts=public_hosts, www_redirect=False)
        self.probe = TrustedHostMiddleware(
            app, allowed_hosts=[*public_hosts, "healthcheck.railway.app"], www_redirect=False,
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        is_health_probe = scope["type"] == "http" and scope["path"] == "/health" and scope["method"] == "GET"
        middleware = self.probe if is_health_probe else self.public
        await middleware(scope, receive, send)


def loopback(host: str | None) -> bool:
    if host == "localhost":
        return True
    try:
        return bool(host) and ip_address(host).is_loopback
    except ValueError:
        return False


def local_request(request: Request) -> bool:
    origin = request.headers.get("origin")
    try:
        return (
            request.client is not None
            and loopback(request.client.host)
            and loopback(request.url.hostname)
            and request.headers.get("sec-fetch-site") != "cross-site"
            and (not origin or loopback(urlsplit(origin).hostname))
        )
    except ValueError:
        return False


async def read_extract_request(request: Request) -> tuple[ExtractRequest, bytes]:
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise ExtractionError(400, "invalid_request", "Send a bundled sample ID and a verification token when required.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_REQUEST_BYTES:
            raise ExtractionError(413, "request_too_large", "The sample ID request is too large.")
        data.extend(chunk)
    try:
        return ExtractRequest.model_validate_json(data), bytes(data)
    except ValidationError:
        raise ExtractionError(400, "invalid_request", "Send a bundled sample ID and a verification token when required.") from None


def create_app(settings: Settings | None = None, *, provider_transport: httpx.AsyncBaseTransport | None = None,
               quota_transport: httpx.AsyncBaseTransport | None = None,
               turnstile_transport: httpx.AsyncBaseTransport | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    local_quota = LocalQuota(settings)
    active = asyncio.Lock()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(settings.timeout, connect=min(settings.timeout, 5)),
            transport=provider_transport,
            trust_env=False,
        ) as client, httpx.AsyncClient(
            timeout=settings.redis_timeout, transport=quota_transport, trust_env=False,
        ) as redis_client, httpx.AsyncClient(
            timeout=5, limits=httpx.Limits(max_connections=8, max_keepalive_connections=4),
            transport=turnstile_transport, trust_env=False,
        ) as turnstile_client:
            app.state.provider_client = client
            app.state.turnstile_client = turnstile_client
            app.state.quota = DurableQuota(settings, redis_client) if settings.public_enabled else local_quota
            yield

    app = FastAPI(title="DocFlow AI", lifespan=lifespan)
    if settings.frontend_origin:
        app.add_middleware(
            CORSMiddleware, allow_origins=[settings.frontend_origin], allow_methods=["GET", "POST"],
            allow_headers=["Content-Type"], expose_headers=["Retry-After"], allow_credentials=False,
        )
    if settings.hosted:
        app.add_middleware(RailwayHostMiddleware, public_hostname=settings.public_hostname)

    @app.exception_handler(ExtractionError)
    async def extraction_error(_request: Request, error: ExtractionError):
        headers = {"Cache-Control": "no-store"}
        if error.retry_after is not None:
            headers["Retry-After"] = str(error.retry_after)
        return JSONResponse({"code": error.code, "message": error.message}, status_code=error.status, headers=headers)

    @app.get("/health")
    async def health():
        return {"status": "ok"}

    @app.get("/api/samples")
    async def samples(request: Request):
        return {
            "samples": [{"id": sample_id, "filename": filename} for sample_id, filename in SAMPLES.items()],
            "liveEnabled": settings.available and local_request(request),
        }

    @app.post("/api/extract", response_model=ExtractionResult, responses={400: {}, 429: {}, 502: {}, 503: {}, 504: {}})
    async def extract(request: Request, response: Response):
        response.headers["Cache-Control"] = "no-store"
        extraction, body = await read_extract_request(request)
        sample_id = extraction.sampleId
        if sample_id not in SAMPLES:
            raise ExtractionError(400, "unknown_sample", "Choose a bundled synthetic sample invoice.")
        hosted_request = settings.hosted or not local_request(request)
        if hosted_request:
            if not (settings.edge_enabled and settings.public_enabled and settings.live_enabled and settings.api_key):
                raise ExtractionError(503, "public_live_disabled", "Public live extraction is currently disabled.")
            if not settings.durable_configured:
                raise quota_unavailable()
            if not settings.hosted_configured:
                raise challenge_unavailable()
            visitor = verified_visitor(request, body, settings.frontend_origin, settings.edge_secret)
            if not visitor:
                raise ExtractionError(403, "unverified_ingress", "Use the official DocFlow workspace for live extraction.")
            hostname = urlsplit(settings.frontend_origin).hostname
            test_mode = False
        else:
            if settings.public_enabled and not settings.durable_configured:
                raise quota_unavailable()
            if not settings.available:
                raise ExtractionError(503, "live_disabled", "Live extraction is unavailable. Check local configuration or continue in sample mode.")
            visitor = request.client.host
            hostname = request.url.hostname
            test_mode = settings.turnstile_secret in TEST_SECRETS
        challenge_digest = None
        if hosted_request or settings.turnstile_secret:
            challenge_digest = await verify_challenge(
                app.state.turnstile_client, token=extraction.turnstileToken, secret=settings.turnstile_secret,
                hostname=hostname, remote_ip=visitor, test_mode=test_mode,
            )
        if active.locked():
            raise ExtractionError(429, "extraction_in_progress", "An extraction is already running. Wait for it to finish.")
        async with active:
            pdf = load_pdf(sample_id)
            reserving_quota = False
            try:
                async with asyncio.timeout(settings.timeout):
                    retries = settings.public_retries if settings.public_enabled else 1
                    for attempt in range(retries + 1):
                        reserving_quota = True
                        await app.state.quota.reserve(
                            visitor if settings.public_enabled else "loopback", new_interaction=attempt == 0,
                            challenge_digest=challenge_digest if not test_mode else None,
                        )
                        reserving_quota = False
                        try:
                            return await gemini_extract(app.state.provider_client, settings, pdf)
                        except ExtractionError as error:
                            if attempt == retries or not error.retryable:
                                raise
                        await asyncio.sleep(0.3)
            except TimeoutError:
                if reserving_quota and settings.public_enabled:
                    raise quota_unavailable() from None
                raise ExtractionError(504, "provider_timeout", "Gemini timed out. Try again when ready.") from None

    return app


app = create_app()
