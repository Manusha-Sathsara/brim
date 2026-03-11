from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from brim_shared.errors import ProblemDetailError
from brim_worker.cron.scheduler import acquire_cron_lease, mark_cron_success

ALLOWED_CRON_JOBS = {
    "pricing-catalog-sync",
    "semantic-cache-ttl-prune",
    "budget-window-reconciler",
    "anomaly-digest-and-audit",
}

DEFAULT_MODEL_RATES_1M = [
    ("openai", "gpt-4o-mini", 15_000_000, 60_000_000),
    ("groq", "llama-3.1-8b-instant", 5_000_000, 8_000_000),
    ("gemini", "gemini-2.0-flash", 10_000_000, 40_000_000),
]


async def run_cron_job(
    job_name: str,
    pg_sm: async_sessionmaker[AsyncSession],
    mongo_db: Any,
    holder_id: str,
    ttl_s: int = 60,
    force: bool = False,
) -> dict[str, Any]:
    if job_name not in ALLOWED_CRON_JOBS:
        raise ProblemDetailError(422, "UNKNOWN_CRON_JOB", "Invalid job name", f"Unknown cron job: {job_name}")

    token = await acquire_cron_lease(pg_sm, job_name, holder_id=holder_id, ttl_s=ttl_s, force=force)
    if token is None:
        return {"executed": False, "fencing_token": 0}

    if job_name == "pricing-catalog-sync":
        async with pg_sm() as s:
            async with s.begin():
                for prov, model, in_r, out_r in DEFAULT_MODEL_RATES_1M:
                    await s.execute(
                        text(
                            "INSERT INTO model_pricing (provider, model, input_microcents_per_1m, output_microcents_per_1m) "
                            "VALUES (:p, :m, :ir, :or) ON CONFLICT DO NOTHING"
                        ),
                        {"p": prov, "m": model, "ir": in_r, "or": out_r},
                    )
    elif job_name == "semantic-cache-ttl-prune":
        async with pg_sm() as s:
            async with s.begin():
                await s.execute(text("SELECT prune_expired_semantic_cache()"))
    elif job_name == "budget-window-reconciler":
        if mongo_db is not None:
            await mongo_db["usage_rollups_hourly"].estimated_document_count()
    elif job_name == "anomaly-digest-and-audit":
        if mongo_db is not None:
            await mongo_db["usage_rollups_hourly"].estimated_document_count()

    await mark_cron_success(pg_sm, job_name, token)
    return {"executed": True, "fencing_token": token}


async def run_all_cron_jobs_once(
    pg_sm: async_sessionmaker[AsyncSession],
    mongo_db: Any,
    holder_id: str,
    ttl_s: int = 60,
) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for j in sorted(ALLOWED_CRON_JOBS):
        out[j] = await run_cron_job(j, pg_sm, mongo_db, holder_id=holder_id, ttl_s=ttl_s)
    return out
