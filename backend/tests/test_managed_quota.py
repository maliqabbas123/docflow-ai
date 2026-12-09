"""Opt-in managed test. The namespace is unique and the keys expire without cleanup commands."""

import asyncio
import os
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from dotenv import dotenv_values

from app.config import Settings
from app.durable_quota import DurableQuota
from app.extraction import ExtractionError


@pytest.mark.skipif(os.getenv("RUN_MANAGED_QUOTA_SMOKE") != "1", reason="opt-in managed Redis verification")
def test_upstash_managed_reservations():
    file = dotenv_values(Path(__file__).resolve().parents[1] / ".env")
    url = os.getenv("UPSTASH_REDIS_REST_URL") or file.get("UPSTASH_REDIS_REST_URL") or ""
    token = os.getenv("UPSTASH_REDIS_REST_TOKEN") or file.get("UPSTASH_REDIS_REST_TOKEN") or ""
    settings = Settings(
        redis_url=url.rstrip("/"), redis_token=token, visitor_secret=uuid4().hex,
        public_daily=3, public_minute=3, public_visitor_daily=1,
    )
    if not settings.durable_configured:
        pytest.fail("Set the Upstash credentials in backend/.env or the process environment.")

    async def verify():
        namespace = "{docflow:managed-smoke:" + uuid4().hex + "}"
        async with httpx.AsyncClient(trust_env=False) as one, httpx.AsyncClient(trust_env=False) as two:
            primary = DurableQuota(settings, one, namespace=namespace, day_ms=30_000, minute_ms=30_000)
            restarted = DurableQuota(settings, two, namespace=namespace, day_ms=30_000, minute_ms=30_000)
            digest = "a" * 64
            await primary.reserve("192.0.2.1", new_interaction=True, challenge_digest=digest)
            with pytest.raises(ExtractionError) as replay:
                await restarted.reserve("192.0.2.7", new_interaction=True, challenge_digest=digest)
            assert replay.value.code == "challenge_invalid"
            with pytest.raises(ExtractionError) as blocked:
                await restarted.reserve("192.0.2.1", new_interaction=True)
            assert blocked.value.code == "visitor_quota"
            await restarted.reserve("192.0.2.1", new_interaction=False)
            outcomes = await asyncio.gather(
                primary.reserve("192.0.2.2", new_interaction=True),
                restarted.reserve("192.0.2.3", new_interaction=True), return_exceptions=True,
            )
            assert outcomes.count(None) == 1
            denied = next(item for item in outcomes if item is not None)
            assert isinstance(denied, ExtractionError) and denied.status == 429
            assert denied.retry_after and denied.retry_after <= 30
            result = await one.post(
                settings.redis_url, headers={"Authorization": f"Bearer {settings.redis_token}"},
                json=["PTTL", f"{namespace}:calls"], timeout=3,
            )
            assert result.status_code == 200
            assert 0 < result.json()["result"] <= 30_000
    asyncio.run(verify())
