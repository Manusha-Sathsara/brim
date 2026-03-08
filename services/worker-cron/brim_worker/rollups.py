from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from pymongo import ASCENDING, UpdateOne
from pymongo.errors import BulkWriteError

_MAX_UNIX_MS = 4_102_444_800_000  # 2100-01-01T00:00:00Z


async def ensure_mongo_indexes(mongo_db: Any) -> None:
    await mongo_db["usage_events"].create_index([("tenant_id", ASCENDING), ("created_at", ASCENDING)])
    await mongo_db["usage_events"].create_index("created_at", expireAfterSeconds=90 * 86400)
    await mongo_db["usage_rollups_hourly"].create_index(
        [("tenant_id", ASCENDING), ("virtual_key_id", ASCENDING), ("hour_bucket", ASCENDING), ("model", ASCENDING)],
        unique=True,
    )


async def ingest_usage_events(mongo_db: Any, events: list[dict[str, Any]]) -> tuple[int, int]:
    """Idempotently persist usage events (`_id = f'{tenant_id}:{event.id}'`) and roll up newly accepted events hourly."""
    if not events:
        return 0, 0

