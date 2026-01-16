import hashlib
import json
from typing import Any

from brim_shared.errors import ProblemDetailError


def hash_payload(payload: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def check_idempotency(
    store: Any,
    scope_id: str,
    endpoint: str,
    idem_key: str,
    req_hash: str,
) -> dict[str, Any] | None:
    slot = (scope_id, endpoint, idem_key)
    if slot not in store.idempotency:
        return None
    prev_hash, _, prev_body = store.idempotency[slot]
    if prev_hash != req_hash:
        raise ProblemDetailError(409, "IDEMPOTENCY_CONFLICT", "Idempotency mismatch", "Different payload for key.")
    return prev_body


def save_idempotency(
    store: Any,
    scope_id: str,
    endpoint: str,
    idem_key: str,
    req_hash: str,
    status: int,
    body: dict[str, Any],
) -> None:
    store.idempotency[(scope_id, endpoint, idem_key)] = (req_hash, status, body)
