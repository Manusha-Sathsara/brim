import re
import secrets
from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field, field_validator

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
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _normalize_invite_email(v: str) -> str:
    norm = v.strip().lower()
    if len(norm) > 200 or not EMAIL_RE.match(norm):
        raise ValueError("Enter a valid work email address.")
    return norm


class CreateTenantRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    slug: str | None = Field(default=None, pattern=r"^[a-z0-9-]{3,48}$")
    custody_mode: Literal["ZERO_CUSTODY", "ENVELOPE_VAULT", "BYOC_SELF_HOSTED"] = "ENVELOPE_VAULT"

    @field_validator("name")
    @classmethod
    def check_name(cls, v: str) -> str:
        c = v.strip()
        if len(c) < 2:
            raise ValueError("Company name must be at least 2 characters.")
        return c


class UpdateTenantRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    custody_mode: Literal["ZERO_CUSTODY", "ENVELOPE_VAULT", "BYOC_SELF_HOSTED"] | None = None
    payload_retention_enabled: bool | None = None

    @field_validator("name")
    @classmethod
    def check_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        c = v.strip()
        if len(c) < 2:
            raise ValueError("Company name must be at least 2 characters.")
        return c


class InviteMemberRequest(BaseModel):
    email: str = Field(min_length=5, max_length=200)
    role: Literal["OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR"]

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _normalize_invite_email(v)


class AcceptInviteRequest(BaseModel):
    tenant_id: str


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
    await pg_upsert_tenant_and_owner(pg, record, str(principal.user_id), principal.email)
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
        tenant["name"] = body.name
    if body.custody_mode is not None:
        tenant["custody_mode"] = body.custody_mode
    if body.payload_retention_enabled is not None:
        tenant["payload_retention_enabled"] = body.payload_retention_enabled

    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_tenant_and_owner(pg, tenant, str(principal.user_id), principal.email)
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
    invited = [
        {
            "user_id": f"invite:{em}",
            "full_name": "",
            "email": em,
            "role": role,
            "status": "INVITED",
        }
        for (t, em), role in store.pending_invites.items()
        if t == tid
    ]
    return [*active, *invited]


@router.post("/members", status_code=201)
async def add_tenant_member(
    body: InviteMemberRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
) -> dict[str, str]:
    if body.role == "OWNER" and principal.role != "OWNER":
        raise ProblemDetailError(403, "FORBIDDEN", "Owner role restricted", "Only workspace owners can assign the OWNER role.")
    email_norm = body.email
    store = request.app.state.store
    tid = str(principal.tenant_id)
    pg = getattr(request.app.state, "pg_session_factory", None)

    # Check if already a member of THIS workspace only (never leak cross-tenant account existence or full_name).
    already_uid = next(
        (
            uid
            for (t, uid), _r in store.memberships.items()
            if t == tid and store.member_emails.get(uid, (store.users_by_id.get(uid) or {}).get("email", "")).lower() == email_norm
        ),
        None,
    )
    if already_uid is not None:
        raise ProblemDetailError(409, "ALREADY_MEMBER", "Already a team member", "Adjust their role in the member table below.")

    # Always issue a consent-based pending invite to prevent account enumeration & forced workspace joins.
    invite_role = "ADMIN" if body.role == "OWNER" else body.role
    store.pending_invites[(tid, email_norm)] = invite_role
    await pg_upsert_pending_invite(pg, tid, email_norm, invite_role, str(principal.user_id))
    return {
        "user_id": f"invite:{email_norm}",
        "tenant_id": tid,
        "full_name": "",
        "email": email_norm,
        "role": invite_role,
        "status": "INVITED",
    }


@router.get("/my-invites")
async def list_my_pending_invites(
    request: Request,
    principal: Principal = Depends(require_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
) -> list[dict[str, str]]:
    store = request.app.state.store
    u = store.users_by_id.get(str(principal.user_id)) or {}
    my_email = (u.get("email") or principal.email).strip().lower()
    return [
        {
            "tenant_id": tid,
            "company_name": (store.tenants.get(tid) or {}).get("name", "Workspace"),
            "role": role,
        }
        for (tid, em), role in store.pending_invites.items()
        if em == my_email and tid in store.tenants
    ]


@router.post("/invites/accept")
async def accept_pending_invite(
    body: AcceptInviteRequest,
    request: Request,
    principal: Principal = Depends(require_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
) -> dict[str, str]:
    store = request.app.state.store
    uid = str(principal.user_id)
    u = store.users_by_id.get(uid) or {}
    my_email = (u.get("email") or principal.email).strip().lower()
    role = store.pending_invites.pop((body.tenant_id, my_email), None)
    if role is None:
        raise ProblemDetailError(404, "INVITE_NOT_FOUND", "Invite not found", "No pending workspace invitation for your email.")
    store.memberships[(body.tenant_id, uid)] = role
    store.member_emails[uid] = my_email
    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_delete_pending_invite(pg, body.tenant_id, my_email)
    await pg_upsert_membership(pg, body.tenant_id, uid, role)
    return {"tenant_id": body.tenant_id, "user_id": uid, "role": role, "status": "ACTIVE"}


def _count_owners(store: Any, tid: str) -> int:
    return sum(1 for (t, _uid), role in store.memberships.items() if t == tid and role == "OWNER")


@router.patch("/members/{user_id}")
async def update_member_role(
    user_id: str,
    body: UpdateMemberRoleRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
) -> dict[str, str]:
    store = request.app.state.store
    tid = str(principal.tenant_id)
    pg = getattr(request.app.state, "pg_session_factory", None)

    if user_id.startswith("invite:"):
        email_norm = user_id[len("invite:") :].lower()
        if (tid, email_norm) not in store.pending_invites:
            raise ProblemDetailError(404, "NOT_FOUND", "Invite not found", "Pending invite missing.")
        if body.role == "OWNER":
            raise ProblemDetailError(400, "INVALID_ROLE", "Pending invite cannot be OWNER", "Grant OWNER after user accepts.")
        store.pending_invites[(tid, email_norm)] = body.role
        await pg_upsert_pending_invite(pg, tid, email_norm, body.role, str(principal.user_id))
        return {"user_id": user_id, "full_name": "", "email": email_norm, "role": body.role, "status": "INVITED"}

    current_role = store.memberships.get((tid, user_id))
    if current_role is None:
        raise ProblemDetailError(404, "NOT_FOUND", "Member not found", "User does not belong to this workspace.")
    if (body.role == "OWNER" or current_role == "OWNER") and principal.role != "OWNER":
        raise ProblemDetailError(403, "FORBIDDEN", "Owner permissions required", "Only an OWNER can promote to or demote an OWNER.")
    if current_role == "OWNER" and body.role != "OWNER" and _count_owners(store, tid) <= 1:
        raise ProblemDetailError(409, "LAST_OWNER", "Last owner required", "Assign another OWNER before changing this role.")

    store.memberships[(tid, user_id)] = body.role
    await pg_upsert_membership(pg, tid, user_id, body.role)
    u = store.users_by_id.get(user_id) or {}
    return {
        "user_id": user_id,
        "full_name": str(u.get("full_name", "")),
        "email": store.member_emails.get(user_id, str(u.get("email", ""))),
        "role": body.role,
        "status": "ACTIVE",
    }


@router.delete("/members/{user_id}", status_code=204)
async def remove_member(
    user_id: str,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
) -> None:
    store = request.app.state.store
    tid = str(principal.tenant_id)
    pg = getattr(request.app.state, "pg_session_factory", None)

    is_self = user_id == str(principal.user_id)
    if not is_self and principal.role not in {"OWNER", "ADMIN"}:
        raise ProblemDetailError(403, "FORBIDDEN", "Insufficient permissions", "Only OWNER or ADMIN can remove members.")

    if user_id.startswith("invite:"):
        email_norm = user_id[len("invite:") :].lower()
        if (tid, email_norm) not in store.pending_invites:
            raise ProblemDetailError(404, "NOT_FOUND", "Invite not found", "Pending invite missing.")
        store.pending_invites.pop((tid, email_norm), None)
        await pg_delete_pending_invite(pg, tid, email_norm)
        return

    current_role = store.memberships.get((tid, user_id))
    if current_role is None:
        raise ProblemDetailError(404, "NOT_FOUND", "Member not found", "User does not belong to this workspace.")
    if current_role == "OWNER" and principal.role != "OWNER" and not is_self:
        raise ProblemDetailError(403, "FORBIDDEN", "Owner permissions required", "Only an OWNER can remove another OWNER.")
    if current_role == "OWNER" and _count_owners(store, tid) <= 1:
        raise ProblemDetailError(409, "LAST_OWNER", "Last owner required", "Transfer ownership or delete the workspace instead.")

    store.memberships.pop((tid, user_id), None)
    await pg_delete_membership(pg, tid, user_id)
