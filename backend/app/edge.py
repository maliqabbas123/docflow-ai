import hmac
import re
from hashlib import sha256
from ipaddress import ip_address
from time import time

from fastapi import Request


def verified_visitor(request: Request, body: bytes, origin: str, secret: str) -> str | None:
    if request.headers.getlist("origin") != [origin]:
        return None
    fields = [request.headers.getlist(header) for header in (
        "x-docflow-edge-ip", "x-docflow-edge-time", "x-docflow-edge-signature",
    )]
    if any(len(values) != 1 for values in fields):
        return None
    peer, timestamp, signature = (values[0] for values in fields)
    if not re.fullmatch(r"[0-9]{10}", timestamp) or abs(int(time()) - int(timestamp)) > 30:
        return None
    if not re.fullmatch(r"[a-f0-9]{64}", signature) or "%" in peer:
        return None
    try:
        address = ip_address(peer)
    except ValueError:
        return None
    payload = "\n".join(("docflow-v1", "POST", "/api/extract", origin, timestamp, peer, sha256(body).hexdigest()))
    expected = hmac.new(secret.encode(), payload.encode(), sha256).hexdigest()
    return str(address) if hmac.compare_digest(expected, signature) else None
