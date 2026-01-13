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

