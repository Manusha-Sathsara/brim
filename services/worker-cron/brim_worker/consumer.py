from collections.abc import Awaitable, Callable
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from brim_shared.db import tenant_scoped_session

OutboxHandler = Callable[[AsyncSession, dict[str, Any]], Awaitable[None]]


async def drain_outbox_once(
    session_factory: async_sessionmaker[AsyncSession],
    handlers: dict[str, OutboxHandler] | None = None,
    batch_limit: int = 20,
) -> int:
    """Claim pending/stale outbox events via SECURITY DEFINER SKIP LOCKED and execute per-tenant."""
    async with session_factory() as s:
        async with s.begin():
            rows = (
                await s.execute(text("SELECT * FROM claim_outbox_batch(:lim, 60)"), {"lim": batch_limit})
            ).mappings().all()

    processed = 0
    for row in rows:
        tid = UUID(str(row["tenant_id"]))
        ev_id = str(row["id"])
        ev_type = str(row["event_type"])
        payload = row["payload"]
        attempts = int(row["attempts"])
        try:
            if not handlers or ev_type not in handlers:
                raise ValueError(f"Unhandled outbox event_type: {ev_type}")
            async with tenant_scoped_session(session_factory, tid) as ts:
                await handlers[ev_type](ts, payload)
                await ts.execute(
                    text("UPDATE outbox_events SET status = 'DONE', locked_until = NULL WHERE id = :id"),
                    {"id": ev_id},
                )
            processed += 1
        except Exception as exc:
            next_status = "DEAD_LETTER" if attempts >= 5 else "PENDING"
            async with tenant_scoped_session(session_factory, tid) as ts:
                await ts.execute(
                    text(
                        "UPDATE outbox_events SET status = :st, locked_until = NULL, "
                        "available_at = NOW() + make_interval(secs => :backoff), last_error = :err WHERE id = :id"
                    ),
                    {"st": next_status, "backoff": min(300, 2 ** attempts), "err": str(exc)[:500], "id": ev_id},
                )
    return processed
