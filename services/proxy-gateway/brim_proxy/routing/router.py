from dataclasses import dataclass
from typing import Any

from brim_proxy.routing.circuit_breaker import CircuitBreakerRegistry
from brim_proxy.store import PolicyRecord


@dataclass(frozen=True)
class CandidateRoute:
    target_id: str
    vault_key_id: str | None
    provider: str
    base_url: str
    model: str
    trigger_on: tuple[str, ...] = ("429", "5xx", "timeout")

