import time
import uuid

from brim_shared.errors import ProblemDetailError
from brim_shared.hmac_auth import sign_internal, verify_internal


def test_problem_detail_rfc9457_serialization() -> None:
    err = ProblemDetailError(
        status=429,
        code="LOOP_DETECTED",
        title="Runaway agent loop blocked",
        detail="Repeated prompt signature exceeded 6 calls in 20s.",
        instance="/v1/chat/completions",
    )
    payload = err.to_dict(request_id="req-123")
    assert payload["type"] == "https://brim.dev/errors/loop-detected"
    assert payload["status"] == 429
    assert payload["code"] == "LOOP_DETECTED"
    assert payload["request_id"] == "req-123"


def test_hmac_internal_auth_accepts_fresh_and_rejects_tamper_or_skew() -> None:
    secret = "test-internal-secret"
    body = b'{"tenant_id":"abc"}'
    now = 1_767_000_000
    header = sign_internal(secret=secret, body=body, ts=now, nonce="n-1")

    ok, nonce = verify_internal(secret=secret, header=header, body=body, now=now + 10)
    assert ok is True
    assert nonce == "n-1"

    tampered_ok, _ = verify_internal(secret=secret, header=header, body=b'{"tenant_id":"evil"}', now=now + 10)
    assert tampered_ok is False

    stale_ok, _ = verify_internal(secret=secret, header=header, body=body, now=now + 65)
    assert stale_ok is False

    future_ok, _ = verify_internal(secret=secret, header=header, body=body, now=now - 65)
    assert future_ok is False


def test_hmac_rejects_malformed_header() -> None:
    ok, _ = verify_internal(secret="s", header="garbage", body=b"{}", now=int(time.time()))
    assert ok is False
    assert uuid.UUID(int=0).int == 0


def test_fastapi_problem_detail_and_telemetry_middleware() -> None:
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from pydantic import BaseModel

    from brim_shared.errors import register_exception_handlers
    from brim_shared.telemetry import setup_telemetry

    app = FastAPI()
    setup_telemetry(app, "test-svc")
    register_exception_handlers(app)
