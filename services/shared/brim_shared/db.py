import hashlib
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine


def make_async_engine(database_url: str) -> AsyncEngine:
    return create_async_engine(database_url, pool_pre_ping=True, pool_size=5, max_overflow=10)


def make_sessionmaker(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False)


@asynccontextmanager
async def tenant_scoped_session(
    session_factory: async_sessionmaker[AsyncSession],
    tenant_id: UUID,
) -> AsyncIterator[AsyncSession]:
    """Open an async transaction strictly bound to `app.current_tenant` for PostgreSQL RLS."""
    async with session_factory() as session:
        async with session.begin():
            # SET LOCAL scopes the setting strictly to this transaction so pooled connections never leak tenant state.
            await session.execute(
                text("SELECT set_config('app.current_tenant', :tid, true)"),
                {"tid": str(tenant_id)},
            )
            yield session


async def append_audit_log(
    session: AsyncSession,
    tenant_id: UUID,
    actor_id: UUID | None,
    action: str,
    payload: dict[str, Any],
) -> tuple[int, str]:
    """Append a tamper-evident hash-chained row serialized per tenant via advisory xact lock."""
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:lock_key, 0))"),
        {"lock_key": f"audit:{tenant_id}"},
    )
    row = (
        await session.execute(
            text(
                "SELECT tenant_seq, entry_hash FROM audit_logs "
                "WHERE tenant_id = :tid ORDER BY tenant_seq DESC LIMIT 1"
            ),
            {"tid": str(tenant_id)},
        )
    ).first()

    next_seq = (row[0] + 1) if row else 1
    prev_hash = row[1] if row else ("0" * 64)
    canonical = json.dumps(
        {
            "tenant_id": str(tenant_id),
            "tenant_seq": next_seq,
            "actor_id": str(actor_id) if actor_id else None,
            "action": action,
            "payload": payload,
            "prev_hash": prev_hash,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    entry_hash = hashlib.sha256(canonical.encode()).hexdigest()

    await session.execute(
        text(
            "INSERT INTO audit_logs (tenant_id, tenant_seq, actor_id, action, payload, prev_hash, entry_hash) "
            "VALUES (:tid, :seq, :aid, :act, CAST(:pay AS jsonb), :prev, :hash)"
        ),
        {
            "tid": str(tenant_id),
            "seq": next_seq,
            "aid": str(actor_id) if actor_id else None,
            "act": action,
            "pay": json.dumps(payload, sort_keys=True),
            "prev": prev_hash,
            "hash": entry_hash,
        },
    )
    return next_seq, entry_hash
