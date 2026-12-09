from collections import Counter, deque
from datetime import datetime, timezone
from threading import Lock
from time import monotonic

from .config import Settings
from .extraction import ExtractionError


class LocalQuota:
    """Single-process local guard. Every reserved provider attempt counts, including failures."""

    def __init__(self, settings: Settings):
        self.settings = settings
        self.lock = Lock()
        self.day = None
        self.daily_count = 0
        self.visitors: Counter[str] = Counter()
        self.minute: deque[float] = deque()

    async def reserve(self, visitor: str, *, new_interaction: bool, challenge_digest: str | None = None) -> None:
        with self.lock:
            day = datetime.now(timezone.utc).date()
            if self.day != day:
                self.day = day
                self.daily_count = 0
                self.visitors.clear()
            now = monotonic()
            while self.minute and now - self.minute[0] >= 60:
                self.minute.popleft()
            if self.visitors[visitor] >= self.settings.visitor_daily or self.daily_count >= self.settings.global_daily:
                raise ExtractionError(429, "daily_quota", "The local daily extraction limit has been reached. Try after midnight UTC.")
            if len(self.minute) >= self.settings.global_minute:
                raise ExtractionError(429, "minute_quota", "The local extraction rate limit has been reached. Wait a minute and try again.", retry_after=60)
            self.minute.append(now)
            self.daily_count += 1
            self.visitors[visitor] += 1
