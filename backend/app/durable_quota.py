import asyncio
import hashlib
import hmac
import ipaddress
import math
from uuid import uuid4

import httpx

from .config import Settings
from .extraction import ExtractionError
from .turnstile import invalid_challenge

QUOTA_NAMESPACE = "{docflow:live:v1}"
DAY_MS = 86_400_000
MINUTE_MS = 60_000

# Scores use Redis primary time. Count only scores in (now - window, now].
RESERVE = """
local calls, visitor = KEYS[1], KEYS[2]
local member = ARGV[1]
local challenge = KEYS[3]
if challenge and redis.call('EXISTS', challenge) == 1 then
    return {'challenge_invalid', 0}
end
local first = ARGV[2] == '1'
local daily, minute, visitor_daily = tonumber(ARGV[3]), tonumber(ARGV[4]), tonumber(ARGV[5])
local day_ms, minute_ms = tonumber(ARGV[6]), tonumber(ARGV[7])

local time = redis.call('TIME')
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
redis.call('ZREMRANGEBYSCORE', calls, '-inf', now - day_ms)
if first then
    redis.call('ZREMRANGEBYSCORE', visitor, '-inf', now - day_ms)
end

local reason, wait = 'ok', 0
local function check(key, count, limit, window, code)
    if count < limit then return end
    -- Find the event whose expiry brings usage strictly below the current limit.
    local rank = redis.call('ZCARD', key) - limit
    local event = redis.call('ZRANGE', key, rank, rank, 'WITHSCORES')
    local delay = tonumber(event[2]) + window - now
    if delay >= wait then
        reason, wait = code, delay
    end
end

check(calls, redis.call('ZCARD', calls), daily, day_ms, 'daily_quota')
check(calls, redis.call('ZCOUNT', calls, '(' .. (now - minute_ms), '+inf'), minute, minute_ms, 'minute_quota')
if first then
    check(visitor, redis.call('ZCARD', visitor), visitor_daily, day_ms, 'visitor_quota')
end
if reason ~= 'ok' then
    return {reason, wait}
end

if challenge then
    redis.call('SET', challenge, '1', 'EX', 310)
end
redis.call('ZADD', calls, now, member)
redis.call('PEXPIRE', calls, day_ms)
if first then
    redis.call('ZADD', visitor, now, member)
    redis.call('PEXPIRE', visitor, day_ms)
end
return {'ok', 0}
"""

MESSAGES = {
    "daily_quota": "The application has reached its rolling 24-hour extraction limit.",
    "minute_quota": "The application has reached its rolling one-minute extraction limit.",
    "visitor_quota": "Your network has reached its rolling 24-hour live extraction limit.",
}


def visitor_key(peer: str, secret: str) -> str:
    address = ipaddress.ip_address(peer)
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        address = address.ipv4_mapped
    scope = str(address) if address.version == 4 else str(ipaddress.ip_network((address, 64), strict=False))
    return hmac.new(secret.encode(), scope.encode(), hashlib.sha256).hexdigest()


def quota_unavailable() -> ExtractionError:
    return ExtractionError(503, "quota_unavailable", "Live extraction quota protection is unavailable. Sample mode is available.")


class DurableQuota:
    def __init__(
        self, settings: Settings, client: httpx.AsyncClient, *,
        namespace: str = QUOTA_NAMESPACE, day_ms: int = DAY_MS, minute_ms: int = MINUTE_MS,
    ):
        self.settings = settings
        self.client = client
        self.namespace = namespace
        self.day_ms = day_ms
        self.minute_ms = minute_ms

    async def reserve(self, visitor: str, *, new_interaction: bool, challenge_digest: str | None = None) -> None:
        if not self.settings.durable_configured:
            raise quota_unavailable()
        try:
            visitor_digest = visitor_key(visitor, self.settings.visitor_secret)
            keys = [f"{self.namespace}:calls", f"{self.namespace}:visitor:{visitor_digest}"]
            if new_interaction and challenge_digest:
                keys.append(f"{self.namespace}:challenge:{challenge_digest}")
            async with asyncio.timeout(self.settings.redis_timeout):
                response = await self.client.post(
                    self.settings.redis_url,
                    headers={"Authorization": f"Bearer {self.settings.redis_token}"},
                    json=[
                        "EVAL", RESERVE, len(keys), *keys, uuid4().hex,
                        "1" if new_interaction else "0",
                        self.settings.public_daily, self.settings.public_minute,
                        self.settings.public_visitor_daily, self.day_ms, self.minute_ms,
                    ],
                )
                response.raise_for_status()
                body = response.json()
                if not isinstance(body, dict) or "error" in body:
                    raise ValueError("Redis command failed")
                result = body.get("result")
                if not isinstance(result, list) or len(result) != 2:
                    raise ValueError("Unrecognized Redis response")
                code, wait = result
                if type(wait) is not int or not isinstance(code, str):
                    raise ValueError("Unrecognized Redis reservation")
                if code == "ok" and wait == 0:
                    return
                if code == "challenge_invalid" and wait == 0 and len(keys) == 3:
                    raise invalid_challenge()
                if code in MESSAGES and 0 < wait <= self.day_ms:
                    raise ExtractionError(429, code, MESSAGES[code], retry_after=math.ceil(wait / 1000))
                raise ValueError("Unrecognized Redis reservation")
        except (TimeoutError, httpx.HTTPError, ValueError):
            # A timeout may follow a committed reservation. Never retry it or send Gemini afterwards.
            raise quota_unavailable() from None
