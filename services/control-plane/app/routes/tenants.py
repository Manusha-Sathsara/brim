import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field

from app.auth.jwt_rbac import Principal, require_role
from app.routes.idempotency import check_idempotency, hash_payload, save_idempotency
from brim_shared.errors import ProblemDetailError

router = APIRouter(prefix="/api/v1/tenants", tags=["tenants"])


class CreateTenantRequest(BaseModel):
    slug: str = Field(pattern=r"^[a-z0-9-]{3,48}$")
    name: str = Field(min_length=2, max_length=100)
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
