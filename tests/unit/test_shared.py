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

