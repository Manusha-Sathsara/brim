import hashlib
import hmac
import time
import uuid


def sign_internal(secret: str, body: bytes, ts: int | None = None, nonce: str | None = None) -> str:
    """Create `X-Service-Signature` header value: `t=<unix>,n=<nonce>,sig=<hex>`."""
    t = ts if ts is not None else int(time.time())
    n = nonce if nonce is not None else uuid.uuid4().hex
    msg = f"{t}.{n}.".encode() + body
    sig = hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()
    return f"t={t},n={n},sig={sig}"


def verify_internal(
    secret: str,
    header: str,
    body: bytes,
    now: int | None = None,
    max_skew_s: int = 60,
) -> tuple[bool, str]:
    """Verify internal HMAC signature and timestamp skew. Returns `(is_valid, nonce)`."""
    try:
        parts = dict(item.split("=", 1) for item in header.split(","))
        ts = int(parts["t"])
        nonce = parts["n"]
        sig = parts["sig"]
    except (ValueError, KeyError):
        return False, ""

    cur = now if now is not None else int(time.time())
    if abs(cur - ts) > max_skew_s:
        return False, ""

    msg = f"{ts}.{nonce}.".encode() + body
    expected = hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()
    ok = hmac.compare_digest(expected, sig)
    return ok, (nonce if ok else "")
