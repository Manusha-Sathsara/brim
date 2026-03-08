from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker


async def acquire_cron_lease(
    session_factory: async_sessionmaker[AsyncSession],
    job_name: str,
    holder_id: str,
    ttl_s: int = 60,
    force: bool = False,
) -> int | None:
    """Atomically acquire a distributed cron lease using DB server clock (avoids client clock skew)."""
    where_clause = "TRUE" if force else "cron_leases.lease_expires_at <= NOW()"
    async with session_factory() as s:
        async with s.begin():
            row = (
                await s.execute(
                    text(
                        "INSERT INTO cron_leases (job_name, holder_id, fencing_token, lease_expires_at) "
                        "VALUES (:jn, :hid, 1, NOW() + make_interval(secs => :ttl)) "
                        "ON CONFLICT (job_name) DO UPDATE SET "
                        "  holder_id = EXCLUDED.holder_id, "
                        "  fencing_token = cron_leases.fencing_token + 1, "
                        "  lease_expires_at = EXCLUDED.lease_expires_at "
                        f"WHERE {where_clause} "
                        "RETURNING fencing_token"
                    ),
                    {"jn": job_name, "hid": holder_id, "ttl": ttl_s},
                )
            ).first()
            return int(row[0]) if row else None


async def mark_cron_success(
    session_factory: async_sessionmaker[AsyncSession],
    job_name: str,
    fencing_token: int,
) -> None:
    """Record last_success_at while preserving lease_expires_at so fast jobs cannot re-run on the same tick."""
    async with session_factory() as s:
        async with s.begin():
            await s.execute(
                text("UPDATE cron_leases SET last_success_at = NOW() WHERE job_name = :jn AND fencing_token = :tok"),
                {"jn": job_name, "tok": fencing_token},
            )
