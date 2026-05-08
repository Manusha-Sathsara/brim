import re
import secrets
from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field

from app.auth.jwt_rbac import Principal, require_role, require_tenant_role
from app.persistence import (
    pg_delete_membership,
    pg_delete_pending_invite,
    pg_delete_tenant,
    pg_upsert_membership,
    pg_upsert_pending_invite,
    pg_upsert_tenant_and_owner,
)
from app.routes.idempotency import check_idempotency, hash_payload, save_idempotency
from brim_shared.errors import ProblemDetailError

router = APIRouter(prefix="/api/v1/tenants", tags=["tenants"])


class CreateTenantRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    slug: str | None = Field(default=None, pattern=r"^[a-z0-9-]{3,48}$")
    custody_mode: Literal["ZERO_CUSTODY", "ENVELOPE_VAULT", "BYOC_SELF_HOSTED"] = "ENVELOPE_VAULT"


class UpdateTenantRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    custody_mode: Literal["ZERO_CUSTODY", "ENVELOPE_VAULT", "BYOC_SELF_HOSTED"] | None = None
    payload_retention_enabled: bool | None = None


class InviteMemberRequest(BaseModel):
    email: str
    role: Literal["OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR"]


class UpdateMemberRoleRequest(BaseModel):
    role: Literal["OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR"]


def slugify_company(name: str, existing_slugs: set[str]) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:40]
    if len(base) < 3:
        base = f"org-{base or 'brim'}"
    candidate = base
    while candidate in existing_slugs:
        candidate = f"{base[:34]}-{secrets.token_hex(2)}"
    return candidate


def list_user_companies(store: Any, user_id: str) -> list[dict[str, Any]]:
    companies: list[dict[str, Any]] = []
    for (tid, uid), role in store.memberships.items():
        if uid == user_id and tid in store.tenants:
            companies.append({**store.tenants[tid], "role": role})
    return companies


def create_company_record(
    store: Any,
    owner_id: str,
    owner_email: str,
    name: str,
    custody_mode: str = "ENVELOPE_VAULT",
    slug: str | None = None,
) -> dict[str, Any]:
    if slug:
        if slug in store.slugs:
            raise ProblemDetailError(409, "SLUG_EXISTS", "Slug already exists", "Choose another workspace slug.")
        resolved_slug = slug
    else:
        resolved_slug = slugify_company(name, store.slugs)

    tid = str(uuid.uuid4())
    record = {
        "id": tid,
        "slug": resolved_slug,
        "name": name,
        "custody_mode": custody_mode,
        "payload_retention_enabled": False,
    }
    store.tenants[tid] = record
    store.slugs.add(resolved_slug)
    store.memberships[(tid, owner_id)] = "OWNER"
    if owner_email:
        store.member_emails[owner_id] = owner_email
    return record


@router.get("")
async def list_my_tenants(
    request: Request,
    principal: Principal = Depends(require_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
) -> list[dict[str, Any]]:
    return list_user_companies(request.app.state.store, str(principal.user_id))


@router.post("", status_code=201)
async def create_tenant(
    body: CreateTenantRequest,
    request: Request,
    principal: Principal = Depends(require_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
) -> dict[str, Any]:
    store = request.app.state.store
    req_hash = hash_payload(body.model_dump())
    cached = check_idempotency(store, str(principal.user_id), "create_tenant", idempotency_key, req_hash)
    if cached is not None:
        return cached

    record = create_company_record(
        store=store,
        owner_id=str(principal.user_id),
        owner_email=principal.email,
        name=body.name,
        custody_mode=body.custody_mode,
        slug=body.slug,
    )
    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_tenant_and_owner(pg, record, str(principal.user_id))
    save_idempotency(store, str(principal.user_id), "create_tenant", idempotency_key, req_hash, 201, record)
    return record


@router.patch("/current")
async def update_current_tenant(
    body: UpdateTenantRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
) -> dict[str, Any]:
    store = request.app.state.store
    tid = str(principal.tenant_id)
    tenant = store.tenants.get(tid)
    if not tenant:
        raise ProblemDetailError(404, "NOT_FOUND", "Workspace not found", "Active company workspace missing.")
    if body.name is not None:
        tenant["name"] = body.name.strip()
    if body.custody_mode is not None:
        tenant["custody_mode"] = body.custody_mode
    if body.payload_retention_enabled is not None:
        tenant["payload_retention_enabled"] = body.payload_retention_enabled

    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_tenant_and_owner(pg, tenant, str(principal.user_id))
    return {**tenant, "role": principal.role}


@router.delete("/current", status_code=204)
async def delete_current_tenant(
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER")),
) -> None:
    store = request.app.state.store
    tid = str(principal.tenant_id)
    tenant = store.tenants.pop(tid, None)
    if not tenant:
        raise ProblemDetailError(404, "NOT_FOUND", "Workspace not found", "Active company workspace missing.")
    store.slugs.discard(tenant["slug"])
    for key in [k for k in list(store.memberships.keys()) if k[0] == tid]:
        store.memberships.pop(key, None)
    for key in [k for k in list(store.pending_invites.keys()) if k[0] == tid]:
        store.pending_invites.pop(key, None)
    for k_id in [k for k, v in list(store.vault_keys.items()) if v["tenant_id"] == tid]:
        store.vault_keys.pop(k_id, None)
    for vk_id in [k for k, v in list(store.virtual_keys.items()) if v["tenant_id"] == tid]:
        store.virtual_keys.pop(vk_id, None)

    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_delete_tenant(pg, tid)


@router.get("/members")
async def list_tenant_members(
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
) -> list[dict[str, str]]:
    store = request.app.state.store
    tid = str(principal.tenant_id)
    active = [
        {
            "user_id": uid,
            "full_name": str((store.users_by_id.get(uid) or {}).get("full_name", "")),
            "email": store.member_emails.get(uid, (store.users_by_id.get(uid) or {}).get("email", "")),
            "role": role,
            "status": "ACTIVE",
        }
        for (t, uid), role in store.memberships.items()
        if t == tid
    ]


@router.post("/members", status_code=201)
async def add_tenant_member(
    body: InviteMemberRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
) -> dict[str, str]:
    email_norm = body.email.strip().lower()
    store = request.app.state.store
    member_id = store.users_by_email.get(email_norm) or str(uuid.uuid5(uuid.NAMESPACE_DNS, email_norm))
    store.memberships[(str(principal.tenant_id), member_id)] = body.role
    store.member_emails[member_id] = email_norm
    return {"user_id": member_id, "tenant_id": str(principal.tenant_id), "email": email_norm, "role": body.role}
