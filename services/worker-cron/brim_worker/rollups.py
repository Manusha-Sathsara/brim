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

    docs = []
    seen_in_batch: set[str] = set()
    dup_in_batch = 0
    for ev in events:
        tid = str(ev["tenant_id"])
        eid = str(ev["id"])
        scoped_id = f"{tid}:{eid}"
        if scoped_id in seen_in_batch:
            dup_in_batch += 1
            continue
        seen_in_batch.add(scoped_id)
        ts_ms = int(ev.get("created_at_unix_ms") or 0)
        if ts_ms < 0 or ts_ms > _MAX_UNIX_MS:
            ts_ms = int(datetime.now(timezone.utc).timestamp() * 1000)
        created_at = datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc) if ts_ms else datetime.now(timezone.utc)
        docs.append(
            {
                "_id": scoped_id,
                "event_id": eid,
                "tenant_id": tid,
                "virtual_key_id": str(ev["virtual_key_id"]),
                "provider": str(ev.get("provider", "mock")),
                "model": str(ev.get("model", "")),
                "cache_status": str(ev.get("cache_status", "MISS")),
                "guardrail_action": str(ev.get("guardrail_action", "ALLOWED")),
                "prompt_tokens": int(ev.get("prompt_tokens", 0)),
                "completion_tokens": int(ev.get("completion_tokens", 0)),
                "cost_microcents": int(ev.get("cost_microcents", 0)),
                "saved_microcents": int(ev.get("saved_microcents", 0)),
                "gateway_overhead_ms": int(ev.get("gateway_overhead_ms", 0)),
                "created_at": created_at,
            }
        )

    dup_db = 0
    dup_ids: set[str] = set()
    if docs:
        try:
            await mongo_db["usage_events"].insert_many(docs, ordered=False)
        except BulkWriteError as bwe:
            for err in bwe.details.get("writeErrors", []):
                if err.get("code") == 11000:
                    dup_db += 1
                    idx = err.get("index")
                    if isinstance(idx, int) and 0 <= idx < len(docs):
                        dup_ids.add(docs[idx]["_id"])
                else:
                    raise

    accepted_docs = [d for d in docs if d["_id"] not in dup_ids]
    if accepted_docs:
        grouped: dict[tuple[str, str, datetime, str], dict[str, int]] = defaultdict(
            lambda: {"reqs": 0, "hits": 0, "cost": 0, "saved": 0}
        )
        for d in accepted_docs:
            hour_bucket = d["created_at"].replace(minute=0, second=0, microsecond=0)
            g = grouped[(d["tenant_id"], d["virtual_key_id"], hour_bucket, d["model"])]
            g["reqs"] += 1
            g["hits"] += 1 if d["cache_status"].startswith("HIT") else 0
            g["cost"] += d["cost_microcents"]
            g["saved"] += d["saved_microcents"]

        ops = [
            UpdateOne(
                {"tenant_id": tid, "virtual_key_id": vkid, "hour_bucket": hb, "model": mdl},
                {
                    "$inc": {
                        "request_count": vals["reqs"],
                        "cache_hit_count": vals["hits"],
                        "total_cost_microcents": vals["cost"],
                        "total_saved_microcents": vals["saved"],
                    }
                },
                upsert=True,
            )
            for (tid, vkid, hb, mdl), vals in grouped.items()
        ]
        await mongo_db["usage_rollups_hourly"].bulk_write(ops, ordered=False)

    return len(accepted_docs), dup_in_batch + dup_db
