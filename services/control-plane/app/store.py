from dataclasses import dataclass, field
from typing import Any


@dataclass
class InMemoryStore:
    """Control-plane state cache synced with PostgreSQL when pg_session_factory is configured."""

    users_by_id: dict[str, dict[str, Any]] = field(default_factory=dict)
    users_by_email: dict[str, str] = field(default_factory=dict)
    tenants: dict[str, dict[str, Any]] = field(default_factory=dict)
    slugs: set[str] = field(default_factory=set)
    memberships: dict[tuple[str, str], str] = field(default_factory=dict)
    pending_invites: dict[tuple[str, str], str] = field(default_factory=dict)
    member_emails: dict[str, str] = field(default_factory=dict)
    vault_keys: dict[str, dict[str, Any]] = field(default_factory=dict)
    virtual_keys: dict[str, dict[str, Any]] = field(default_factory=dict)
    revoked_jtis: dict[str, float] = field(default_factory=dict)
    user_revoked_before: dict[str, float] = field(default_factory=dict)
    auth_rate_buckets: dict[str, list[float]] = field(default_factory=dict)
    idempotency: dict[tuple[str, str, str], tuple[str, int, Any]] = field(default_factory=dict)
