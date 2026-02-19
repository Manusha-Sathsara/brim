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
    cache_similarity_threshold: float = 0.92
    is_revoked: bool = False


class ProxyStore:
    """In-memory policy + pricing store; shortcut: replaced by PostgresPoolStore + Redis hydration in live compose."""

    def __init__(self) -> None:
        self.virtual_keys: dict[str, PolicyRecord] = {}
        self.zero_custody_policies: dict[str, PolicyRecord] = {}
        self.vault_keys: dict[str, dict[str, Any]] = {}
        self.usage_buffer: list[dict[str, Any]] = []
        # 1 USD = 100,000,000 microcents (1e8); default mock pricing = $1/1M in, $2/1M out
        self.pricing_per_1m: dict[str, tuple[int, int]] = {
            "mock-gpt-4o": (100_000_000, 200_000_000),
            "gpt-4o-mini": (15_000_000, 60_000_000),
            "text-embedding-3-small": (2_000_000, 0),
        }

    def seed_vault_key(
        self,
        vault_id: uuid.UUID,
        tenant_id: uuid.UUID,
        provider: str,
        custom_base_url: str,
        wrapped: WrappedKey,
    ) -> None:
        self.vault_keys[str(vault_id)] = {
            "id": vault_id,
            "tenant_id": tenant_id,
            "provider": provider,
            "custom_base_url": custom_base_url.rstrip("/"),
            "wrapped": wrapped,
        }

    def seed_virtual_key(self, raw_key: str, policy: PolicyRecord) -> None:
        sha = hashlib.sha256(raw_key.encode()).hexdigest()
        self.virtual_keys[sha] = policy

    def seed_zero_custody_policy(self, policy_key: str, policy: PolicyRecord) -> None:
        self.zero_custody_policies[policy_key] = policy

    def compute_cost_microcents(self, model: str, prompt_tokens: int, completion_tokens: int) -> int:
        in_tok = max(0, prompt_tokens)
        out_tok = max(0, completion_tokens)
        in_rate, out_rate = self.pricing_per_1m.get(model, (100_000_000, 200_000_000))
        return (in_tok * in_rate + out_tok * out_rate) // 1_000_000

    @classmethod
    def with_demo_key(cls, kek_pub_pem: bytes) -> "ProxyStore":
        store = cls()
        t_id, v_id, vk_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
        wrapped = encrypt_upstream_key(kek_pub_pem, tenant_id=t_id, key_id=v_id, version=1, plaintext="sk-demo-upstream")
        store.seed_vault_key(v_id, t_id, "mock", "http://mock-llm/v1", wrapped)
        store.seed_virtual_key(
            "brm_vk_demo",
            PolicyRecord(
                tenant_id=t_id,
                virtual_key_id=vk_id,
                custody_mode="ENVELOPE_VAULT",
                daily_cap_microcents=100_000_000,
                monthly_cap_microcents=1_000_000_000,
                routing_policy={"mode": "balanced", "primary": {"vault_key_id": str(v_id), "model": "mock-gpt-4o"}},
            ),
        )
        return store
