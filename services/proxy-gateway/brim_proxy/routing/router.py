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


def select_candidate_routes(
    policy: PolicyRecord,
    route_hint: str,
    prompt_chars: int,
    requested_model: str | None,
    breakers: CircuitBreakerRegistry | None,
    store_vault_keys: dict[str, dict[str, Any]],
) -> list[CandidateRoute]:
    """Order primary/economy + fallback routes while skipping OPEN circuit breakers."""
    rp = policy.routing_policy
    mode = rp.get("mode", "balanced")
    use_economy = (
        route_hint == "economy"
        or (route_hint == "auto" and mode == "economy")
        or (route_hint == "auto" and mode == "balanced" and prompt_chars <= 24 and rp.get("economy") is not None)
    )
    first_spec = rp["economy"] if (use_economy and rp.get("economy")) else rp["primary"]
    specs = [first_spec] + list(rp.get("fallbacks") or [])

    routes: list[CandidateRoute] = []
    for idx, spec in enumerate(specs):
        vk_id = spec.get("vault_key_id")
        if vk_id:
