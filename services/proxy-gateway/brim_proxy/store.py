from dataclasses import dataclass
import hashlib
import uuid
from typing import Any

from app.vault.envelope import WrappedKey, encrypt_upstream_key


@dataclass
class PolicyRecord:
    tenant_id: uuid.UUID
    virtual_key_id: uuid.UUID
    custody_mode: str
    daily_cap_microcents: int
    monthly_cap_microcents: int
    routing_policy: dict[str, Any]
    loop_max_repeats: int = 6
    loop_window_seconds: int = 20
    semantic_cache_enabled: bool = True
    is_revoked: bool = False

