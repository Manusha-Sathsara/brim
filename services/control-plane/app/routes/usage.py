from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, Query, Request
from pydantic import BaseModel, Field

from app.auth.jwt_rbac import Principal, require_tenant_role
from app.routes.idempotency import check_idempotency, hash_payload, save_idempotency
from brim_worker.rollups import ingest_usage_events

router = APIRouter(prefix="/api/v1", tags=["usage"])


class ByocUsageEventIn(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    virtual_key_id: str = Field(min_length=1, max_length=80)
    provider: str = Field(default="openai", min_length=1, max_length=40)
    model: str = Field(min_length=1, max_length=120)
    cache_status: str = Field(default="MISS", min_length=1, max_length=40)
    guardrail_action: str = Field(default="ALLOWED", min_length=1, max_length=40)
    prompt_tokens: int = Field(ge=0, le=50_000_000)
    completion_tokens: int = Field(ge=0, le=50_000_000)
    cost_microcents: int = Field(ge=0, le=100_000_000_000_000)
    saved_microcents: int = Field(default=0, ge=0, le=100_000_000_000_000)
    gateway_overhead_ms: int = Field(default=0, ge=0, le=300_000)
    created_at_unix_ms: int | None = Field(default=None, ge=0, le=4_102_444_800_000)


class ByocUsageBatchIn(BaseModel):
    events: list[ByocUsageEventIn] = Field(min_length=1, max_length=500)


@router.post("/byoc/usage", status_code=202)
async def ingest_byoc_usage(
    body: ByocUsageBatchIn,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER")),
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
) -> dict[str, int]:
    tid = str(principal.tenant_id)
    store = request.app.state.store
    req_hash = hash_payload(body.model_dump())
    cached = check_idempotency(store, tid, "byoc_usage", idempotency_key, req_hash)
    if cached is not None:
        return cached

    docs = [{**ev.model_dump(), "tenant_id": tid} for ev in body.events]
    if request.app.state.mongo_db is not None:
        accepted, dedup = await ingest_usage_events(request.app.state.mongo_db, docs)
    else:
        accepted, dedup = len(docs), 0

    resp = {"accepted": accepted, "deduplicated": dedup}
    save_idempotency(store, tid, "byoc_usage", idempotency_key, req_hash, 202, resp)
    return resp


@router.get("/usage/events")
async def list_usage_events(
    request: Request,
    virtual_key_id: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
) -> dict[str, list[dict[str, Any]]]:
    tid = str(principal.tenant_id)
    if request.app.state.mongo_db is None:
        return {"events": []}
    filt: dict[str, Any] = {"tenant_id": tid}
    if virtual_key_id:
        filt["virtual_key_id"] = virtual_key_id
    cursor = request.app.state.mongo_db["usage_events"].find(filt).sort("created_at", -1).limit(limit)
    rows = []
    async for doc in cursor:
        doc["created_at"] = doc["created_at"].isoformat()
        rows.append(doc)
    return {"events": rows}


@router.get("/usage/summary")
async def usage_summary(
    request: Request,
    group_by: Literal["virtual_key", "model", "day"] | None = Query(default=None),
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
) -> dict[str, list[dict[str, Any]]]:
    tid = str(principal.tenant_id)
    if request.app.state.mongo_db is None:
        return {"rollups": []}

    if group_by is None:
        cursor = (
            request.app.state.mongo_db["usage_rollups_hourly"]
            .find({"tenant_id": tid}, {"_id": 0})
            .sort("hour_bucket", -1)
            .limit(200)
        )
        rows = []
        async for doc in cursor:
            doc["hour_bucket"] = doc["hour_bucket"].isoformat()
            rows.append(doc)
        return {"rollups": rows}

    group_expr: Any = (
        "$virtual_key_id"
        if group_by == "virtual_key"
        else ("$model" if group_by == "model" else {"$dateToString": {"format": "%Y-%m-%d", "date": "$hour_bucket"}})
    )
    pipeline = [
        {"$match": {"tenant_id": tid}},
        {
            "$group": {
                "_id": group_expr,
                "request_count": {"$sum": "$request_count"},
                "cache_hit_count": {"$sum": "$cache_hit_count"},
                "total_cost_microcents": {"$sum": "$total_cost_microcents"},
                "total_saved_microcents": {"$sum": "$total_saved_microcents"},
            }
        },
        {"$sort": {"total_cost_microcents": -1}},
        {"$limit": 200},
    ]
    rows = []
    cursor = await request.app.state.mongo_db["usage_rollups_hourly"].aggregate(pipeline)
    async for doc in cursor:
        doc["group"] = doc.pop("_id")
        rows.append(doc)
    return {"rollups": rows}
