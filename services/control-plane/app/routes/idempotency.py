import hashlib
import json
from typing import Any

from brim_shared.errors import ProblemDetailError


def hash_payload(payload: dict[str, Any]) -> str:
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


