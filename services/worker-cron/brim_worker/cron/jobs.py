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

