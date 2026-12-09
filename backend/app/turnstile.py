import asyncio
from datetime import datetime, timezone
from hashlib import sha256

import httpx

from .extraction import ExtractionError

SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify"
ACTION = "live_extract"
TEST_SECRETS = frozenset({
    "1x0000000000000000000000000000000AA",
    "2x0000000000000000000000000000000AA",
    "3x0000000000000000000000000000000AA",
})


def invalid_challenge() -> ExtractionError:
    return ExtractionError(400, "challenge_invalid", "Complete a new verification challenge and try again.")


def challenge_unavailable() -> ExtractionError:
    return ExtractionError(503, "challenge_unavailable", "Live verification is unavailable. Sample mode is available.")


async def verify_challenge(
    client: httpx.AsyncClient, *, token: str | None, secret: str, hostname: str,
    remote_ip: str, test_mode: bool = False,
) -> str:
    if not token:
        raise ExtractionError(400, "challenge_required", "Complete the verification challenge before extracting.")
    try:
        async with asyncio.timeout(5):
            response = await client.post(SITEVERIFY, json={"secret": secret, "response": token, "remoteip": remote_ip})
            response.raise_for_status()
            verdict = response.json()
    except (TimeoutError, httpx.HTTPError, ValueError):
        raise challenge_unavailable() from None
    if not isinstance(verdict, dict) or type(verdict.get("success")) is not bool:
        raise challenge_unavailable()
    errors = verdict.get("error-codes", [])
    if not isinstance(errors, list):
        raise challenge_unavailable()
    if any(code in errors for code in ("internal-error", "invalid-input-secret", "missing-input-secret", "bad-request")):
        raise challenge_unavailable()
    if verdict["success"] is not True:
        raise invalid_challenge()
    if test_mode:
        # Cloudflare dummy keys return a fixed hostname and omit the action.
        if secret not in TEST_SECRETS or verdict.get("hostname") != "example.com":
            raise invalid_challenge()
    else:
        if verdict.get("hostname") != hostname or verdict.get("action") != ACTION:
            raise invalid_challenge()
        try:
            issued = datetime.fromisoformat(verdict["challenge_ts"])
            age = (datetime.now(timezone.utc) - issued).total_seconds()
        except (KeyError, TypeError, ValueError):
            raise invalid_challenge() from None
        if not -5 <= age <= 300:
            raise invalid_challenge()
    return sha256(token.encode()).hexdigest()
