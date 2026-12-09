import asyncio
import base64
import json
from dataclasses import replace
from io import BytesIO
from threading import Event, Thread

import httpx
import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter

from app import extraction
from app.config import Settings
from app.main import create_app

ENABLED = Settings(api_key="mock-key", live_enabled=True)


def provider_json(payload, finish_reason="STOP"):
    return httpx.Response(200, json={"candidates": [{
        "finishReason": finish_reason,
        "content": {"parts": [{"text": json.dumps(payload)}]},
    }]})


def backend(handler, settings=ENABLED, **kwargs):
    return TestClient(
        create_app(settings, provider_transport=httpx.MockTransport(handler)),
        client=kwargs.pop("client", ("127.0.0.1", 10000)),
        base_url="http://127.0.0.1",
        **kwargs,
    )


def no_provider(_request):
    pytest.fail("The request must be rejected before contacting Gemini.")


def test_health_and_sample_listing_are_provider_independent():
    with backend(no_provider, Settings()) as client:
        assert client.get("/health").json() == {"status": "ok"}
        listing = client.get("/api/samples").json()
        assert listing == {
            "samples": [{"id": key, "filename": name} for key, name in extraction.SAMPLES.items()],
            "liveEnabled": False,
        }


def test_extracts_bundled_pdf_with_rest_contract():
    def handler(request):
        assert request.url.path.endswith("/gemini-3.5-flash-lite:generateContent")
        assert request.url.host == "generativelanguage.googleapis.com"
        assert not request.url.query
        assert request.headers["x-goog-api-key"] == "mock-key"
        body = json.loads(request.content)
        part = body["contents"][0]["parts"][1]["inlineData"]
        assert part["mimeType"] == "application/pdf"
        assert base64.b64decode(part["data"]) == (extraction.SAMPLE_DIR / extraction.SAMPLES["discrepancy"]).read_bytes()
        config = body["generationConfig"]
        assert config["responseMimeType"] == "application/json"
        assert config["maxOutputTokens"] == 2048
        return provider_json({
            "supplierName": "Orchard Mill Commercial", "invoiceDate": "2026-12-04", "currency": "GBP",
            "totalMinor": 60000, "items": [{"description": "Oak flooring", "quantity": 4, "sku": "OAK-80"}],
        })

    with backend(handler) as client:
        assert client.get("/api/samples").json()["liveEnabled"] is True
        response = client.post("/api/extract", json={"sampleId": "discrepancy"})
        assert response.status_code == 200
        assert response.json() == {
            "mode": "live",
            "invoice": {
                "supplierName": "Orchard Mill Commercial", "invoiceNumber": None, "invoiceDate": "2026-12-04",
                "currency": "GBP", "subtotalMinor": None, "taxMinor": None, "totalMinor": 60000, "items": [{
                    "id": "line-1", "description": "Oak flooring", "sku": "OAK-80",
                    "quantity": 4, "unitPriceMinor": None, "lineTotalMinor": None,
                }],
            },
            "warnings": [],
        }


@pytest.mark.parametrize("value", [{}, {"items": None}, {"items": []}])
def test_empty_extraction_preserves_null_fields(value):
    with backend(lambda _: provider_json(value)) as client:
        body = client.post("/api/extract", json={"sampleId": "standard"}).json()
        assert body["mode"] == "live"
        assert body["invoice"]["totalMinor"] is None
        assert body["invoice"]["items"] == []
        assert body["warnings"]


@pytest.mark.parametrize("payload", [
    {"totalMinor": "60000"}, {"totalMinor": True}, {"currency": "USD"},
    {"invoiceDate": "2026-02-30"}, {"items": [{"quantity": 0.0001}]},
    {"items": [{"id": "provided-by-model"}]}, {"unexpected": "raw data marker"},
])
def test_malformed_invoice_is_sanitized(payload):
    with backend(lambda _: provider_json(payload)) as client:
        response = client.post("/api/extract", json={"sampleId": "standard"})
        assert response.status_code == 502
        assert response.json()["code"] == "invalid_provider_response"
        assert "raw data marker" not in response.text


@pytest.mark.parametrize("handler", [
    lambda _: httpx.Response(200, text="not json"),
    lambda _: httpx.Response(200, json={"candidates": []}),
    lambda _: provider_json({"totalMinor": 60000}, "MAX_TOKENS"),
])
def test_bad_provider_envelope(handler):
    with backend(handler) as client:
        response = client.post("/api/extract", json={"sampleId": "standard"})
        assert response.status_code == 502
        assert response.json()["code"] == "invalid_provider_response"


@pytest.mark.parametrize(("value", "code"), [
    ({"sampleId": "unknown"}, "unknown_sample"),
    ({"sampleId": "../../secret"}, "unknown_sample"),
    ({"sampleId": "https://example.test/invoice.pdf"}, "unknown_sample"),
    ({"sampleId": "standard", "path": "/secret"}, "invalid_request"),
    ({"url": "https://example.test/invoice.pdf"}, "invalid_request"),
])
def test_rejects_non_allowlisted_inputs(value, code):
    with backend(no_provider) as client:
        response = client.post("/api/extract", json=value)
        assert response.status_code == 400
        assert response.json()["code"] == code


def test_rejects_multipart_and_oversized_requests():
    with backend(no_provider) as client:
        assert client.post("/api/extract", files={"file": ("test.pdf", b"%PDF")}).status_code == 400
        assert client.post("/api/extract", json={"sampleId": "x" * 4200}).status_code == 413


@pytest.mark.parametrize(("status", "code"), [
    (429, "provider_quota"),
    (403, "provider_configuration"),
    (400, "provider_rejected"),
])
def test_provider_errors_do_not_retry_or_expose_body(status, code):
    calls = 0

    def handler(_):
        nonlocal calls
        calls += 1
        return httpx.Response(status, text="private provider details")

    with backend(handler) as client:
        response = client.post("/api/extract", json={"sampleId": "standard"})
        assert response.json()["code"] == code
        assert "private provider details" not in response.text
        assert calls == 1


def test_provider_timeout_has_no_retry():
    def handler(request):
        raise httpx.ReadTimeout("provider secret detail", request=request)

    with backend(handler) as client:
        response = client.post("/api/extract", json={"sampleId": "standard"})
        assert response.status_code == 504
        assert response.json()["code"] == "provider_timeout"
        assert "secret detail" not in response.text


def test_total_timeout_bounds_a_slow_response():
    async def handler(_request):
        await asyncio.sleep(0.3)
        return provider_json({})

    with backend(handler, replace(ENABLED, timeout=0.03)) as client:
        assert client.post("/api/extract", json={"sampleId": "standard"}).status_code == 504


@pytest.mark.parametrize(("limit", "code"), [
    ({"visitor_daily": 1}, "daily_quota"),
    ({"global_daily": 1}, "daily_quota"),
    ({"global_minute": 1}, "minute_quota"),
])
def test_quota_counts_failed_provider_attempts(limit, code):
    calls = 0

    def handler(_):
        nonlocal calls
        calls += 1
        return httpx.Response(503)

    with backend(handler, replace(ENABLED, **limit)) as client:
        response = client.post("/api/extract", json={"sampleId": "standard"})
        assert response.status_code == 429
        assert response.json()["code"] == code
        assert calls == 1
        if code == "minute_quota":
            assert response.headers["Retry-After"] == "60"


def test_one_bounded_retry_on_provider_5xx():
    calls = 0

    def handler(_request):
        nonlocal calls
        calls += 1
        return httpx.Response(503)

    with backend(handler) as client:
        response = client.post("/api/extract", json={"sampleId": "standard"})
        assert response.status_code == 503
        assert calls == 2


def test_concurrent_run_is_rejected():
    started = Event()
    release = Event()

    async def handler(_request):
        started.set()
        while not release.is_set():
            await asyncio.sleep(0.01)
        return provider_json({})

    results = []
    with backend(handler) as client:
        thread = Thread(target=lambda: results.append(client.post("/api/extract", json={"sampleId": "standard"}).status_code))
        thread.start()
        try:
            assert started.wait(2)
            duplicate = client.post("/api/extract", json={"sampleId": "standard"})
            assert duplicate.status_code == 429
            assert duplicate.json()["code"] == "extraction_in_progress"
        finally:
            release.set()
            thread.join(2)
        assert results == [200]


@pytest.mark.parametrize(("settings", "peer", "headers", "code"), [
    (Settings(), "127.0.0.1", {}, "live_disabled"),
    (replace(ENABLED, api_key=""), "127.0.0.1", {}, "live_disabled"),
    (replace(ENABLED, public_enabled=True), "127.0.0.1", {}, "quota_unavailable"),
    (ENABLED, "192.0.2.45", {}, "public_live_disabled"),
    (ENABLED, "127.0.0.1", {"host": "public.example"}, "public_live_disabled"),
    (ENABLED, "127.0.0.1", {"origin": "https://public.example"}, "public_live_disabled"),
])
def test_disabled_and_public_requests_fail_closed(settings, peer, headers, code):
    with backend(no_provider, settings, client=(peer, 10000)) as client:
        response = client.post("/api/extract", json={"sampleId": "standard"}, headers=headers)
        assert response.status_code == 503
        assert response.json()["code"] == code


def test_invalid_bundled_pdf_is_rejected_before_provider(monkeypatch, tmp_path):
    monkeypatch.setattr(extraction, "SAMPLE_DIR", tmp_path)
    path = tmp_path / extraction.SAMPLES["standard"]
    with backend(no_provider) as client:
        assert client.post("/api/extract", json={"sampleId": "standard"}).status_code == 503
        path.write_bytes(b"broken")
        assert client.post("/api/extract", json={"sampleId": "standard"}).status_code == 422
        writer = PdfWriter()
        for _ in range(4):
            writer.add_blank_page(width=250, height=250)
        with BytesIO() as pdf:
            writer.write(pdf)
            path.write_bytes(pdf.getvalue())
        assert client.post("/api/extract", json={"sampleId": "standard"}).status_code == 422
        monkeypatch.setattr(extraction, "MAX_PDF_BYTES", 24)
        assert client.post("/api/extract", json={"sampleId": "standard"}).status_code == 413
