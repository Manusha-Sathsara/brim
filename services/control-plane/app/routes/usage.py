from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, Query, Request
from pydantic import BaseModel, Field

from app.auth.jwt_rbac import Principal, require_tenant_role
from app.routes.idempotency import check_idempotency, hash_payload, save_idempotency
from brim_worker.rollups import ingest_usage_events

router = APIRouter(prefix="/api/v1", tags=["usage"])


class ByocUsageEventIn(BaseModel):
    id: str
    virtual_key_id: str
    provider: str = "openai"
    model: str
    cache_status: str = "MISS"
    guardrail_action: str = "ALLOWED"
    prompt_tokens: int = Field(ge=0)
    completion_tokens: int = Field(ge=0)
    cost_microcents: int = Field(ge=0)
    saved_microcents: int = Field(default=0, ge=0)
    gateway_overhead_ms: int = Field(default=0, ge=0)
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

