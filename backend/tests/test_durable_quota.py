import asyncio
import json
import os
import shutil
import subprocess
import time
from dataclasses import replace

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.durable_quota import DurableQuota, visitor_key
from app.extraction import ExtractionError
from app.main import create_app

PUBLIC = Settings(
    api_key="mock-gemini", live_enabled=True, public_enabled=True,
    redis_url="https://example.upstash.io", redis_token="mock-redis",
    visitor_secret="local-test-pseudonym-secret-32-bytes",
)
PATH = "/api/extract"
BODY = {"sampleId": "standard"}


def response(_request):
    return httpx.Response(200, json={"candidates": [{
        "finishReason": "STOP", "content": {"parts": [{"text": '{"items": []}'}]},
    }]})


def app_client(quota_handler, provider_handler=response, settings=PUBLIC, *, peer="127.0.0.1"):
    return TestClient(create_app(
        settings, quota_transport=httpx.MockTransport(quota_handler),
        provider_transport=httpx.MockTransport(provider_handler),
    ), base_url="http://127.0.0.1", client=(peer, 10000))


def unexpected(_request):
    pytest.fail("A provider call or quota request escaped the safety gate.")


def test_peer_normalization_uses_server_secret_and_ipv6_network():
    secret = PUBLIC.visitor_secret
    assert visitor_key("127.0.0.1", secret) == visitor_key("::ffff:127.0.0.1", secret)
    assert visitor_key("2001:db8::1", secret) == visitor_key("2001:db8::abcd", secret)
    assert visitor_key("2001:db8:1::1", secret) != visitor_key("2001:db8::1", secret)
    assert visitor_key("127.0.0.1", secret) != visitor_key("127.0.0.1", "different secret")


@pytest.mark.parametrize("patch", [
    {"redis_url": ""}, {"redis_url": "http://example.upstash.io"},
    {"redis_url": "https://example.upstash.io/?token=x"}, {"redis_token": ""},
    {"visitor_secret": "short"},
])
def test_durable_mode_fails_closed_for_invalid_config(patch):
    with app_client(unexpected, unexpected, replace(PUBLIC, **patch)) as client:
        assert client.get("/health").status_code == 200
        assert client.get("/api/samples").json()["liveEnabled"] is False
        result = client.post(PATH, json=BODY)
        assert result.status_code == 503
        assert result.json()["code"] == "quota_unavailable"


@pytest.mark.parametrize("result", [
    {"error": "internal detail"}, {"result": ["ok", 1]}, {"result": ["ok", False]},
    {"result": [[], 0]}, {"result": None}, [],
])
def test_ambiguous_rest_result_fails_closed(result):
    with app_client(lambda _: httpx.Response(200, json=result), unexpected) as client:
        assert client.post(PATH, json=BODY).json()["code"] == "quota_unavailable"


@pytest.mark.parametrize("status", [401, 429, 500, 503])
def test_upstream_redis_http_errors_are_quota_unavailability(status):
    with app_client(lambda _: httpx.Response(status, text="private Redis details"), unexpected) as client:
        result = client.post(PATH, json=BODY)
        assert result.status_code == 503
        assert result.json()["code"] == "quota_unavailable"
        assert "private Redis details" not in result.text


def test_redis_timeout_fails_closed_and_is_not_retried():
    requests = 0

    async def slow(_request):
        nonlocal requests
        requests += 1
        await asyncio.sleep(0.2)
        return httpx.Response(200, json={"result": ["ok", 0]})

    with app_client(slow, unexpected, replace(PUBLIC, redis_timeout=0.02)) as client:
        result = client.post(PATH, json=BODY)
        assert result.status_code == 503
        assert result.json()["code"] == "quota_unavailable"
        assert requests == 1


def test_api_deadline_during_redis_reservation_fails_closed():
    async def slow(_request):
        await asyncio.sleep(0.2)

    with app_client(slow, unexpected, replace(PUBLIC, timeout=0.02)) as client:
        result = client.post(PATH, json=BODY)
        assert result.status_code == 503
        assert result.json()["code"] == "quota_unavailable"


def test_confirmed_limit_rejection_return_retry_after():
    with app_client(lambda _: httpx.Response(200, json={"result": ["visitor_quota", 65432]}), unexpected) as client:
        result = client.post(PATH, json=BODY)
        assert result.status_code == 429
        assert result.headers["Retry-After"] == "66"
        assert result.json()["code"] == "visitor_quota"


def test_exact_origin_cors_preflight_and_no_remote_public_api():
    settings = replace(PUBLIC, frontend_origin="https://docflow.pages.dev")
    with app_client(unexpected, unexpected, settings, peer="192.0.2.10") as client:
        headers = {"Origin": settings.frontend_origin, "Access-Control-Request-Method": "POST",
                   "Access-Control-Request-Headers": "content-type"}
        assert client.options(PATH, headers=headers).headers["access-control-allow-origin"] == settings.frontend_origin
        assert client.options(PATH, headers={**headers, "Origin": "https://unapproved.example"}).status_code == 400
        assert client.post(PATH, json=BODY, headers={"X-Forwarded-For": "127.0.0.1"}).json()["code"] == "public_live_disabled"
    with app_client(unexpected, unexpected, replace(settings, hosted=True, public_hostname="docflow.up.railway.app")) as client:
        assert client.post(PATH, json=BODY, headers={"Host": "docflow.up.railway.app"}).json()["code"] == "public_live_disabled"


def test_railway_healthcheck_host_is_allowed_only_on_health(monkeypatch):
    monkeypatch.setenv("RAILWAY_ENVIRONMENT_ID", "test-environment")
    monkeypatch.setenv("RAILWAY_PUBLIC_DOMAIN", "docflow.up.railway.app")
    monkeypatch.setenv("LIVE_EXTRACTION_ENABLED", "true")
    monkeypatch.setenv("GEMINI_API_KEY", "mock-gemini")
    monkeypatch.setenv("PUBLIC_LIVE_ENABLED", "false")
    monkeypatch.setenv("PUBLIC_EDGE_ENABLED", "false")
    settings = Settings.from_env()
    assert settings.hosted and settings.public_hostname == "docflow.up.railway.app"

    with app_client(unexpected, unexpected, settings) as client:
        railway_probe = {"Host": "healthcheck.railway.app"}
        public = {"Host": settings.public_hostname}
        assert client.get("/health", headers=railway_probe).json() == {"status": "ok"}
        assert client.get("/health", headers=public).status_code == 200
        assert client.get("/api/samples", headers=railway_probe).status_code == 400
        assert client.post(PATH, headers=railway_probe, json=BODY).status_code == 400
        assert client.get("/health", headers={"Host": "unapproved.example"}).status_code == 400
        assert client.post(PATH, headers=public, json=BODY).json()["code"] == "public_live_disabled"


def test_railway_without_public_domain_accepts_probe_only(monkeypatch):
    monkeypatch.setenv("RAILWAY_ENVIRONMENT_ID", "test-environment")
    monkeypatch.delenv("RAILWAY_PUBLIC_DOMAIN", raising=False)

    with app_client(unexpected, unexpected, Settings.from_env()) as client:
        assert client.get("/health", headers={"Host": "healthcheck.railway.app"}).status_code == 200
        assert client.get("/health", headers={"Host": "docflow.up.railway.app"}).status_code == 400
        assert client.post(PATH, json=BODY).status_code == 400


@pytest.fixture
def redis(tmp_path):
    server = os.getenv("DOCFLOW_REDIS_SERVER") or shutil.which("redis-server")
    cli = os.getenv("DOCFLOW_REDIS_CLI") or shutil.which("redis-cli")
    if not server or not cli:
        pytest.skip("Install redis-server and redis-cli for Lua integration tests.")
    socket = tmp_path / "redis.sock"
    process = subprocess.Popen(
        [server, "--port", "0", "--unixsocket", str(socket), "--save", "", "--appendonly", "no"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )

    def command(*args):
        output = subprocess.check_output([cli, "--json", "-s", str(socket), *map(str, args)], text=True)
        return json.loads(output)

    try:
        for _ in range(100):
            if socket.exists():
                break
            if process.poll() is not None:
                pytest.fail("Temporary Redis server could not start.")
            time.sleep(0.02)
        assert command("PING") == "PONG"
        yield command
    finally:
        process.terminate()
        process.wait(timeout=5)


def redis_http(redis):
    def execute(request):
        command = json.loads(request.content)
        assert request.headers["Authorization"] == "Bearer mock-redis"
        assert command[0] == "EVAL"
        assert "127.0.0.1" not in command[4]
        return httpx.Response(200, json={"result": redis(*command)})
    return execute


def test_concurrent_reservations_across_two_backends_share_application_limit(redis):
    async def workflow():
        settings = replace(PUBLIC, public_minute=3)
        async def execute(request):
            return await asyncio.to_thread(redis_http(redis), request)
        left = httpx.MockTransport(execute)
        right = httpx.MockTransport(execute)
        async with httpx.AsyncClient(transport=left) as one, httpx.AsyncClient(transport=right) as two:
            limiters = [DurableQuota(settings, client) for client in (one, two)]
            results = await asyncio.gather(*[
                limiters[index % 2].reserve(f"192.0.2.{index + 1}", new_interaction=True)
                for index in range(12)
            ], return_exceptions=True)
        assert results.count(None) == 3
        assert all(isinstance(error, ExtractionError) and error.code == "minute_quota"
                   for error in results if error is not None)
    asyncio.run(workflow())
    assert redis("ZCARD", "{docflow:live:v1}:calls") == 3


def test_new_backend_instances_share_visitor_and_global_daily_history(redis):
    quota = redis_http(redis)
    settings = replace(PUBLIC, public_daily=2, public_visitor_daily=1)
    with app_client(quota, settings=settings) as client:
        assert client.post(PATH, json=BODY, headers={"X-Forwarded-For": "198.51.100.1"}).status_code == 200
    with app_client(quota, settings=settings) as restarted:
        result = restarted.post(PATH, json=BODY, headers={"X-Forwarded-For": "198.51.100.2"})
        assert result.json()["code"] == "visitor_quota"
        assert 86_370 <= int(result.headers["Retry-After"]) <= 86_400
    with app_client(quota, settings=settings, peer="127.0.0.2") as another:
        assert another.post(PATH, json=BODY).status_code == 200
    with app_client(quota, settings=settings, peer="127.0.0.3") as another:
        assert another.post(PATH, json=BODY).json()["code"] == "daily_quota"


@pytest.mark.parametrize("retries", [0, 1])
def test_retry_counts_attempts_once_per_send_and_visitor_once(redis, retries):
    calls = []

    def provider(_request):
        calls.append(True)
        return httpx.Response(503)

    settings = replace(PUBLIC, public_visitor_daily=1, public_retries=retries)
    with app_client(redis_http(redis), provider, settings) as client:
        assert client.post(PATH, json=BODY).status_code == 503
        assert client.post(PATH, json=BODY).json()["code"] == "visitor_quota"
    visitor = visitor_key("127.0.0.1", settings.visitor_secret)
    assert redis("ZCARD", f"{{docflow:live:v1}}:visitor:{visitor}") == 1
    assert redis("ZCARD", "{docflow:live:v1}:calls") == len(calls) == retries + 1


def test_retry_never_sends_when_application_quota_is_spent(redis):
    calls = []

    def provider(_request):
        calls.append(True)
        return httpx.Response(503)

    with app_client(redis_http(redis), provider, replace(PUBLIC, public_daily=1)) as client:
        assert client.post(PATH, json=BODY).json()["code"] == "daily_quota"
    assert len(calls) == 1


def test_committed_reservation_with_lost_acknowledgement_is_not_refunded(redis):
    execute = redis_http(redis)
    sends = 0

    def lose_first_reply(request):
        nonlocal sends
        result = execute(request)
        sends += 1
        if sends == 1:
            raise httpx.ReadTimeout("Reservation may have been committed", request=request)
        return result

    with app_client(lose_first_reply, unexpected, replace(PUBLIC, public_daily=1)) as client:
        assert client.post(PATH, json=BODY).json()["code"] == "quota_unavailable"
        assert client.post(PATH, json=BODY).json()["code"] == "daily_quota"
    assert sends == 2
    assert redis("ZCARD", "{docflow:live:v1}:calls") == 1


def test_rolling_windows_and_idle_expiration(redis):
    async def workflow():
        transport = httpx.MockTransport(redis_http(redis))
        async with httpx.AsyncClient(transport=transport) as client:
            limiter = DurableQuota(replace(PUBLIC, public_minute=1, public_visitor_daily=1), client,
                                   namespace="{test:expiry}", day_ms=1300, minute_ms=450)
            async def denied(peer, code):
                with pytest.raises(ExtractionError) as error:
                    await limiter.reserve(peer, new_interaction=True)
                assert error.value.code == code

            await limiter.reserve("192.0.2.1", new_interaction=True)
            await denied("192.0.2.2", "minute_quota")
            await asyncio.sleep(0.47)
            await denied("192.0.2.1", "visitor_quota")
            await limiter.reserve("192.0.2.2", new_interaction=True)
            assert redis("ZCARD", "{test:expiry}:calls") == 2
            await asyncio.sleep(0.86)
            await limiter.reserve("192.0.2.1", new_interaction=True)
            assert redis("ZCARD", "{test:expiry}:calls") == 2
            await asyncio.sleep(1.35)
            assert redis("EXISTS", "{test:expiry}:calls") == 0
            visitor = visitor_key("192.0.2.1", PUBLIC.visitor_secret)
            assert redis("EXISTS", f"{{test:expiry}}:visitor:{visitor}") == 0
    asyncio.run(workflow())


ORIGIN = "https://docflow.pages.dev"
HOSTED = replace(
    PUBLIC, hosted=True, public_hostname="docflow.up.railway.app", edge_enabled=True, frontend_origin=ORIGIN,
    edge_secret="mock-edges-share-a-private-long-key", turnstile_secret="mock-turnstile-secret",
)
TOKEN = "verified-challenge-token"


def hosted_client(turnstile, quota=unexpected, provider=unexpected, settings=HOSTED):
    return TestClient(create_app(
        settings, quota_transport=httpx.MockTransport(quota),
        provider_transport=httpx.MockTransport(provider),
        turnstile_transport=httpx.MockTransport(turnstile),
    ), base_url="https://docflow.up.railway.app", client=("192.0.2.5", 10000))


def signed_payload(token=TOKEN, *, peer="198.51.100.7", offset=0):
    from hashlib import sha256
    import hmac

    body = json.dumps({**BODY, **({"turnstileToken": token} if token is not None else {})}).encode()
    timestamp = str(int(time.time()) + offset)
    message = "\n".join(("docflow-v1", "POST", PATH, ORIGIN, timestamp, peer, sha256(body).hexdigest()))
    signature = hmac.new(HOSTED.edge_secret.encode(), message.encode(), sha256).hexdigest()
    return body, {
        "Origin": ORIGIN, "Content-Type": "application/json", "X-Docflow-Edge-Ip": peer,
        "X-Docflow-Edge-Time": timestamp, "X-Docflow-Edge-Signature": signature,
    }


def turnstile_success(**overrides):
    from datetime import datetime, timezone

    return httpx.Response(200, json={
        "success": True, "hostname": "docflow.pages.dev", "action": "live_extract",
        "challenge_ts": datetime.now(timezone.utc).isoformat(), **overrides,
    })


@pytest.mark.parametrize("headers", [
    {"X-Forwarded-For": "127.0.0.1", "CF-Connecting-IP": "127.0.0.1"},
    {"X-Docflow-Edge-Signature": "a" * 64},
    {"Origin": "https://another.pages.dev"},
    {"X-Docflow-Edge-Ip": "198.51.100.17"},
])
def test_unverified_origin_or_visitor_never_reaches_siteverify(headers):
    body, signed = signed_payload()
    if "X-Forwarded-For" in headers:
        signed = {"Origin": ORIGIN, "Content-Type": "application/json"}
    with hosted_client(unexpected) as client:
        rejected = client.post(PATH, content=body, headers={**signed, **headers})
        assert rejected.status_code == 403
        assert rejected.json()["code"] == "unverified_ingress"


def test_stale_edge_proof_and_modified_body_are_rejected():
    body, headers = signed_payload(offset=-31)
    with hosted_client(unexpected) as client:
        assert client.post(PATH, content=body, headers=headers).status_code == 403
        body, headers = signed_payload()
        assert client.post(PATH, content=body.replace(b"standard", b"unmatched"), headers=headers).status_code == 403


@pytest.mark.parametrize("patch", [
    {"hosted": True, "edge_enabled": False}, {"public_enabled": False}, {"live_enabled": False},
])
def test_public_flags_are_mandatory(patch):
    body, headers = signed_payload()
    with hosted_client(unexpected, settings=replace(HOSTED, **patch)) as client:
        assert client.post(PATH, content=body, headers=headers).json()["code"] == "public_live_disabled"


@pytest.mark.parametrize("secret", ["", "1x0000000000000000000000000000000AA"])
def test_hosted_refuses_missing_and_dummy_turnstile_secrets(secret):
    body, headers = signed_payload()
    with hosted_client(unexpected, settings=replace(HOSTED, turnstile_secret=secret)) as client:
        assert client.post(PATH, content=body, headers=headers).json()["code"] == "challenge_unavailable"


def test_token_required_before_siteverify_and_quota():
    body, headers = signed_payload(None)
    with hosted_client(unexpected) as client:
        result = client.post(PATH, content=body, headers=headers)
        assert result.status_code == 400
        assert result.json()["code"] == "challenge_required"
        assert result.headers["access-control-allow-origin"] == ORIGIN


@pytest.mark.parametrize("verdict", [
    lambda: httpx.Response(200, json={"success": False, "error-codes": ["invalid-input-response"]}),
    lambda: httpx.Response(200, json={"success": False, "error-codes": ["timeout-or-duplicate"]}),
    lambda: turnstile_success(hostname="unapproved.example"),
    lambda: turnstile_success(action="other_action"),
    lambda: turnstile_success(challenge_ts="2020-01-01T00:00:00Z"),
    lambda: turnstile_success(challenge_ts="2026-12-09T00:00:00"),
])
def test_invalid_expired_and_mismatched_challenges_never_reach_quota_or_gemini(verdict):
    body, headers = signed_payload()
    with hosted_client(lambda _: verdict()) as client:
        result = client.post(PATH, content=body, headers=headers)
        assert result.status_code == 400
        assert result.json()["code"] == "challenge_invalid"


@pytest.mark.parametrize("verdict", [
    lambda: httpx.Response(504), lambda: httpx.Response(200, text="malformed"),
    lambda: httpx.Response(200, json={"success": False, "error-codes": ["internal-error"]}),
])
def test_siteverify_unavailable_fails_closed(verdict):
    body, headers = signed_payload()
    with hosted_client(lambda _: verdict()) as client:
        result = client.post(PATH, content=body, headers=headers)
        assert result.status_code == 503
        assert result.json()["code"] == "challenge_unavailable"


def test_siteverify_timeout_fails_closed():
    def timeout(request):
        raise httpx.ReadTimeout("provider unavailable", request=request)

    body, headers = signed_payload()
    with hosted_client(timeout) as client:
        assert client.post(PATH, content=body, headers=headers).json()["code"] == "challenge_unavailable"


def test_redis_blocks_concurrent_token_replay_even_if_siteverify_accepts_twice(redis):
    from concurrent.futures import ThreadPoolExecutor
    from hashlib import sha256

    def verify(request):
        assert str(request.url) == "https://challenges.cloudflare.com/turnstile/v0/siteverify"
        assert json.loads(request.content) == {
            "secret": HOSTED.turnstile_secret, "response": TOKEN, "remoteip": "198.51.100.7",
        }
        return turnstile_success()

    body, headers = signed_payload()
    headers["X-Forwarded-For"] = "127.0.0.2"
    headers["CF-Connecting-IP"] = "127.0.0.3"
    quota = redis_http(redis)
    with hosted_client(verify, quota, response) as first, hosted_client(verify, quota, response) as second:
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda client: client.post(PATH, content=body, headers=headers), (first, second)))
    assert sorted(result.status_code for result in results) == [200, 400]
    assert next(result for result in results if result.status_code == 400).json()["code"] == "challenge_invalid"
    assert redis("ZCARD", "{docflow:live:v1}:calls") == 1
    assert redis("ZCARD", "{docflow:live:v1}:visitor:" + visitor_key("198.51.100.7", HOSTED.visitor_secret)) == 1
    key = "{docflow:live:v1}:challenge:" + sha256(TOKEN.encode()).hexdigest()
    assert 0 < redis("TTL", key) <= 310


def test_official_dummy_response_on_loopback_never_weakens_hosted_checks():
    dummy = "1x0000000000000000000000000000000AA"
    settings = Settings(api_key="mock-gemini", live_enabled=True, turnstile_secret=dummy)
    app = create_app(
        settings, provider_transport=httpx.MockTransport(response),
        turnstile_transport=httpx.MockTransport(lambda _: httpx.Response(200, json={"success": True, "hostname": "example.com"})),
    )
    with TestClient(app, base_url="http://127.0.0.1", client=("127.0.0.1", 10000)) as client:
        assert client.post(PATH, json=BODY).json()["code"] == "challenge_required"
        assert client.post(PATH, json={**BODY, "turnstileToken": TOKEN}).status_code == 200
