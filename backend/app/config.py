import os
import re
from dataclasses import dataclass, field
from urllib.parse import urlsplit


def positive_setting(name: str, default: int, maximum: int | None = None, minimum: int = 1) -> int:
    value = int(os.getenv(name, str(default)))
    if value < minimum or (maximum is not None and value > maximum):
        raise ValueError(f"{name} is outside its allowed range.")
    return value


def https_origin(value: str) -> bool:
    try:
        url = urlsplit(value)
        return (
            bool(url.hostname) and url.scheme == "https" and url.username is None
            and url.password is None and not url.path and not url.query and not url.fragment
            and value == f"https://{url.netloc}" and (url.port is None or url.port == 443)
            and not any(character.isspace() for character in value)
        )
    except ValueError:
        return False


@dataclass(frozen=True)
class Settings:
    api_key: str = field(default="", repr=False)
    model: str = "gemini-3.5-flash-lite"
    live_enabled: bool = False
    public_enabled: bool = False
    timeout: float = 60
    visitor_daily: int = 5
    global_daily: int = 100
    global_minute: int = 10
    public_daily: int = 50
    public_minute: int = 5
    public_visitor_daily: int = 5
    public_retries: int = 1
    redis_timeout: float = 3
    redis_url: str = field(default="", repr=False)
    redis_token: str = field(default="", repr=False)
    visitor_secret: str = field(default="", repr=False)
    frontend_origin: str = ""
    hosted: bool = False
    edge_enabled: bool = False
    edge_secret: str = field(default="", repr=False)
    turnstile_secret: str = field(default="", repr=False)
    public_hostname: str = ""

    @property
    def hosted_configured(self) -> bool:
        from .turnstile import TEST_SECRETS

        return (
            self.durable_configured and https_origin(self.frontend_origin)
            and len(self.edge_secret.encode()) >= 32 and bool(self.turnstile_secret)
            and self.turnstile_secret not in TEST_SECRETS
        )

    @property
    def durable_configured(self) -> bool:
        return (
            https_origin(self.redis_url) and bool(self.redis_token)
            and not any(character.isspace() for character in self.redis_token)
            and len(self.visitor_secret.encode()) >= 32
        )

    @property
    def available(self) -> bool:
        return self.live_enabled and bool(self.api_key) and not self.hosted and (not self.public_enabled or self.durable_configured)

    @classmethod
    def from_env(cls) -> "Settings":
        model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,79}", model):
            raise ValueError("GEMINI_MODEL must be a model identifier.")
        origin = os.getenv("FRONTEND_ORIGIN", "").strip()
        if origin and not https_origin(origin):
            raise ValueError("FRONTEND_ORIGIN must be an exact HTTPS origin.")
        public_hostname = os.getenv("RAILWAY_PUBLIC_DOMAIN", "").strip().lower()
        if public_hostname and not re.fullmatch(
            r"(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+",
            public_hostname,
        ):
            raise ValueError("RAILWAY_PUBLIC_DOMAIN must be a hostname without a scheme, path, or port.")
        return cls(
            api_key=os.getenv("GEMINI_API_KEY", "").strip(),
            model=model,
            live_enabled=os.getenv("LIVE_EXTRACTION_ENABLED", "false").lower() == "true",
            public_enabled=os.getenv("PUBLIC_LIVE_ENABLED", "false").lower() != "false",
            timeout=positive_setting("GEMINI_TIMEOUT_SECONDS", 60, 60),
            visitor_daily=positive_setting("LOCAL_VISITOR_DAILY_ATTEMPTS", 5, 5),
            global_daily=positive_setting("LOCAL_GLOBAL_DAILY_ATTEMPTS", 100, 100),
            global_minute=positive_setting("LOCAL_GLOBAL_MINUTE_ATTEMPTS", 10, 10),
            public_daily=positive_setting("PUBLIC_GLOBAL_DAILY_ATTEMPTS", 50),
            public_minute=positive_setting("PUBLIC_GLOBAL_MINUTE_ATTEMPTS", 5),
            public_visitor_daily=positive_setting("PUBLIC_VISITOR_DAILY_REQUESTS", 5),
            public_retries=positive_setting("PUBLIC_PROVIDER_RETRIES", 1, 1, minimum=0),
            redis_timeout=positive_setting("REDIS_TIMEOUT_SECONDS", 3, 5),
            redis_url=os.getenv("UPSTASH_REDIS_REST_URL", "").strip().rstrip("/"),
            redis_token=os.getenv("UPSTASH_REDIS_REST_TOKEN", "").strip(),
            visitor_secret=os.getenv("QUOTA_VISITOR_SECRET", ""),
            frontend_origin=origin,
            hosted=bool(os.getenv("RAILWAY_ENVIRONMENT_ID") or public_hostname),
            edge_enabled=os.getenv("PUBLIC_EDGE_ENABLED", "false").lower() == "true",
            edge_secret=os.getenv("EDGE_ORIGIN_SECRET", ""),
            turnstile_secret=os.getenv("TURNSTILE_SECRET_KEY", "").strip(),
            public_hostname=public_hostname,
        )
