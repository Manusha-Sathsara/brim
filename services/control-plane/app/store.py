from dataclasses import dataclass, field
from typing import Any


@dataclass
class InMemoryStore:
    """Test/local store; shortcut: bounded in-memory maps used before PostgresPoolStore wires up in live DB smoke."""

    tenants: dict[str, dict[str, Any]] = field(default_factory=dict)
    slugs: set[str] = field(default_factory=set)
    memberships: dict[tuple[str, str], str] = field(default_factory=dict)
    vault_keys: dict[str, dict[str, Any]] = field(default_factory=dict)
    virtual_keys: dict[str, dict[str, Any]] = field(default_factory=dict)
    idempotency: dict[tuple[str, str, str], tuple[str, int, Any]] = field(default_factory=dict)
