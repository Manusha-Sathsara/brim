import re
import secrets
from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field

from app.auth.jwt_rbac import Principal, require_role, require_tenant_role
from app.routes.idempotency import check_idempotency, hash_payload, save_idempotency
from brim_shared.errors import ProblemDetailError

router = APIRouter(prefix="/api/v1/tenants", tags=["tenants"])


class CreateTenantRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    slug: str | None = Field(default=None, pattern=r"^[a-z0-9-]{3,48}$")
    custody_mode: Literal["ZERO_CUSTODY", "ENVELOPE_VAULT", "BYOC_SELF_HOSTED"] = "ENVELOPE_VAULT"


class InviteMemberRequest(BaseModel):
    email: str
    role: Literal["OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR"]


@router.post("", status_code=201)
async def create_tenant(
    body: CreateTenantRequest,
    request: Request,
    principal: Principal = Depends(require_role("OWNER", "ADMIN")),
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
) -> dict[str, str]:
    store = request.app.state.store
    req_hash = hash_payload(body.model_dump())
    cached = check_idempotency(store, str(principal.user_id), "create_tenant", idempotency_key, req_hash)
    if cached is not None:
        return cached

    if body.slug in store.slugs:
        raise ProblemDetailError(409, "SLUG_EXISTS", "Slug already exists", "Choose another workspace slug.")

    tid = str(uuid.uuid4())
    record = {"id": tid, "slug": body.slug, "name": body.name, "custody_mode": body.custody_mode}
    store.tenants[tid] = record
    store.slugs.add(body.slug)
    store.memberships[(tid, str(principal.user_id))] = "OWNER"
    save_idempotency(store, str(principal.user_id), "create_tenant", idempotency_key, req_hash, 201, record)
    return record


@router.post("/members", status_code=201)
async def add_tenant_member(
    body: InviteMemberRequest,
    request: Request,
    principal: Principal = Depends(require_role("OWNER", "ADMIN")),
) -> dict[str, str]:
    if principal.tenant_id is None:
        raise ProblemDetailError(400, "TENANT_REQUIRED", "Missing tenant", "Token must be scoped to a tenant.")
    member_id = str(uuid.uuid5(uuid.NAMESPACE_DNS, body.email))
    request.app.state.store.memberships[(str(principal.tenant_id), member_id)] = body.role
    return {"user_id": member_id, "tenant_id": str(principal.tenant_id), "role": body.role}
