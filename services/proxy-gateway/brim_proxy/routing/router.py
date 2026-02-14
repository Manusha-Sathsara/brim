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
            vk_rec = store_vault_keys.get(str(vk_id))
            if not vk_rec or vk_rec["tenant_id"] != policy.tenant_id:
                continue
            target_id = str(vk_id)
            provider = vk_rec["provider"]
            base_url = vk_rec["custom_base_url"]
        else:
            if not spec.get("base_url"):
                continue
            target_id = f"zc:{policy.virtual_key_id}:{idx}"
            provider = spec.get("provider", "mock")
            base_url = spec["base_url"].rstrip("/")

        if breakers is not None and not breakers.allow_request(target_id):
            continue

        model = (requested_model if (idx == 0 and requested_model and not use_economy) else None) or spec["model"]
        routes.append(
            CandidateRoute(
                target_id=target_id,
                vault_key_id=str(vk_id) if vk_id else None,
                provider=provider,
                base_url=base_url,
                model=model,
                trigger_on=tuple(spec.get("trigger_on") or ("429", "5xx", "timeout")),
            )
        )
    return routes
