from datetime import datetime, timezone
import re
from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field, field_validator

from app.auth.jwt_rbac import Principal, get_current_principal, issue_session_jwt
from app.auth.passwords import hash_password, verify_password
from app.persistence import pg_revoke_all_user_sessions, pg_revoke_jti, pg_upsert_tenant_and_owner, pg_upsert_user
from app.routes.tenants import create_company_record, list_user_companies
from brim_shared.errors import ProblemDetailError

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _normalize_email(email: str) -> str:
    norm = email.strip().lower()
    if not EMAIL_RE.match(norm):
        raise ValueError("Enter a valid email address.")
    return norm


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    company_name: str | None = Field(default=None, min_length=2, max_length=100)
    custody_mode: Literal["ZERO_CUSTODY", "ENVELOPE_VAULT", "BYOC_SELF_HOSTED"] = "ENVELOPE_VAULT"

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _normalize_email(v)


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=200)
    password: str = Field(min_length=1, max_length=128)
    tenant_id: str | None = None

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _normalize_email(v)


class SwitchCompanyRequest(BaseModel):
    tenant_id: str


class UpdateProfileRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: str | None = Field(default=None, min_length=5, max_length=200)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str | None) -> str | None:
        return _normalize_email(v) if v is not None else None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


def _cookie_secure(request: Request) -> bool:
    app_env = getattr(request.app.state, "app_env", "local")
    forwarded_proto = request.headers.get("x-forwarded-proto", "")
    scheme = forwarded_proto.split(",")[0].strip().lower() or request.url.scheme.lower()
    return app_env == "production" and scheme == "https"


def _set_session_cookie(response: Response, token: str, request: Request) -> None:
    response.set_cookie(
        key="brim_session",
        value=token,
        httponly=True,
        samesite="lax",
        secure=_cookie_secure(request),
        max_age=8 * 3600,
        path="/",
    )


def _clear_session_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(
        key="brim_session",
        path="/",
        httponly=True,
        samesite="lax",
        secure=_cookie_secure(request),
    )


def _public_user(user: dict[str, Any]) -> dict[str, Any]:
    return {"id": user["id"], "full_name": user["full_name"], "email": user["email"]}


def _require_signing_key(request: Request) -> bytes:
    priv = getattr(request.app.state, "jwt_priv_pem", b"")
    if not priv:
        raise ProblemDetailError(503, "AUTH_UNCONFIGURED", "Auth unavailable", "JWT signing key not configured.")
    return priv


def _claim_in_memory_invites(store: Any, email_norm: str, uid_str: str) -> None:
    to_claim = [(tid, em) for (tid, em) in list(store.pending_invites.keys()) if em == email_norm]
    for tid, em in to_claim:
        role = store.pending_invites.pop((tid, em))
        store.memberships[(tid, uid_str)] = role


@router.post("/register", status_code=201)
async def register_user(body: RegisterRequest, request: Request, response: Response) -> dict[str, Any]:
    store = request.app.state.store
    email_norm = body.email
    if email_norm in store.users_by_email:
        raise ProblemDetailError(409, "EMAIL_EXISTS", "Email already registered", "Log in or use another work email.")

    priv = _require_signing_key(request)
    uid = uuid.uuid4()
    user_rec = {
        "id": str(uid),
        "full_name": body.full_name.strip(),
        "email": email_norm,
        "password_hash": hash_password(body.password),
    }
    store.users_by_id[str(uid)] = user_rec
    store.users_by_email[email_norm] = str(uid)
    store.member_emails[str(uid)] = email_norm

    _claim_in_memory_invites(store, email_norm, str(uid))
    pg = getattr(request.app.state, "pg_session_factory", None)
    claimed_pg = await pg_upsert_user(pg, user_rec)
    for tid, role in claimed_pg:
        store.memberships[(tid, str(uid))] = role

    active_tid: uuid.UUID | None = None
    active_role = "OWNER"
    if body.company_name:
        company = create_company_record(
            store=store,
            owner_id=str(uid),
            owner_email=email_norm,
            name=body.company_name.strip(),
            custody_mode=body.custody_mode,
        )
        await pg_upsert_tenant_and_owner(pg, company, str(uid))
        active_tid = uuid.UUID(company["id"])
    else:
        companies = list_user_companies(store, str(uid))
        if companies:
            active_tid = uuid.UUID(companies[0]["id"])
            active_role = companies[0]["role"]

    token = issue_session_jwt(
        priv_pem=priv,
        issuer=request.app.state.jwt_issuer,
        user_id=uid,
        email=email_norm,
        role=active_role,
        tenant_id=active_tid,
    )
    _set_session_cookie(response, token, request)
    return {
        "access_token": token,
        "user": _public_user(user_rec),
        "active_tenant_id": str(active_tid) if active_tid else None,
        "role": active_role,
        "companies": list_user_companies(store, str(uid)),
    }


@router.post("/login")
async def login_user(body: LoginRequest, request: Request, response: Response) -> dict[str, Any]:
    store = request.app.state.store
    email_norm = body.email
    uid_str = store.users_by_email.get(email_norm)
    user_rec = store.users_by_id.get(uid_str) if uid_str else None
    if not user_rec or not verify_password(body.password, user_rec["password_hash"]):
        raise ProblemDetailError(401, "INVALID_CREDENTIALS", "Invalid email or password", "Check credentials and retry.")

    priv = _require_signing_key(request)
    companies = list_user_companies(store, user_rec["id"])
    chosen = None
    if body.tenant_id:
        chosen = next((c for c in companies if c["id"] == body.tenant_id), None)
        if chosen is None:
            raise ProblemDetailError(403, "FORBIDDEN", "No membership", "Not a member of the requested company.")
    elif companies:
        chosen = companies[0]

    role = chosen["role"] if chosen else "OWNER"
    token = issue_session_jwt(
        priv_pem=priv,
        issuer=request.app.state.jwt_issuer,
        user_id=uuid.UUID(user_rec["id"]),
        email=email_norm,
        role=role,
        tenant_id=uuid.UUID(chosen["id"]) if chosen else None,
    )
    _set_session_cookie(response, token, request)
    return {
        "access_token": token,
        "user": _public_user(user_rec),
        "active_tenant_id": chosen["id"] if chosen else None,
        "role": role,
        "companies": companies,
    }


@router.post("/refresh")
async def refresh_session(
    request: Request,
    response: Response,
    principal: Principal = Depends(get_current_principal),
) -> dict[str, Any]:
    priv = _require_signing_key(request)
    store = request.app.state.store
    uid = str(principal.user_id)
    user_rec = store.users_by_id.get(uid) or {"id": uid, "full_name": "", "email": principal.email}
    token = issue_session_jwt(
        priv_pem=priv,
        issuer=request.app.state.jwt_issuer,
        user_id=principal.user_id,
        email=user_rec["email"],
        role=principal.role,
        tenant_id=principal.tenant_id,
    )
    _set_session_cookie(response, token, request)
    return {
        "user": _public_user(user_rec),
        "active_tenant_id": str(principal.tenant_id) if principal.tenant_id else None,
        "role": principal.role,
        "companies": list_user_companies(store, uid),
    }


@router.post("/logout")
async def logout_user(
    request: Request,
    response: Response,
) -> dict[str, bool]:
    store = request.app.state.store
    pg = getattr(request.app.state, "pg_session_factory", None)
    try:
        principal = get_current_principal(request, request.headers.get("authorization"))
        if principal.jti:
            exp_ts = float(principal.exp or (datetime.now(timezone.utc).timestamp() + 8 * 3600))
            store.revoked_jtis[principal.jti] = exp_ts
            await pg_revoke_jti(pg, principal.jti, str(principal.user_id), exp_ts)
    except ProblemDetailError:
        pass
    _clear_session_cookie(response, request)
    return {"ok": True}


@router.post("/logout-all")
async def logout_all_sessions(
    request: Request,
    response: Response,
    principal: Principal = Depends(get_current_principal),
) -> dict[str, bool]:
    store = request.app.state.store
    pg = getattr(request.app.state, "pg_session_factory", None)
    now_ts = datetime.now(timezone.utc).timestamp()
    store.user_revoked_before[str(principal.user_id)] = now_ts
    await pg_revoke_all_user_sessions(pg, str(principal.user_id), now_ts)
    _clear_session_cookie(response, request)
    return {"ok": True}


@router.get("/me")
async def get_me(request: Request, principal: Principal = Depends(get_current_principal)) -> dict[str, Any]:
    store = request.app.state.store
    uid = str(principal.user_id)
    user_rec = store.users_by_id.get(uid) or {"id": uid, "full_name": "", "email": principal.email}
    return {
        "user": _public_user(user_rec),
        "active_tenant_id": str(principal.tenant_id) if principal.tenant_id else None,
        "role": principal.role,
        "companies": list_user_companies(store, uid),
        "exp": principal.exp,
    }


@router.patch("/me")
async def update_me(
    body: UpdateProfileRequest,
    request: Request,
    response: Response,
    principal: Principal = Depends(get_current_principal),
) -> dict[str, Any]:
    store = request.app.state.store
    uid = str(principal.user_id)
    user_rec = store.users_by_id.get(uid)
    if not user_rec:
        raise ProblemDetailError(404, "USER_NOT_FOUND", "User not found", "Account does not exist.")

    old_email = user_rec["email"]
    if body.email and body.email != old_email:
        if body.email in store.users_by_email and store.users_by_email[body.email] != uid:
            raise ProblemDetailError(409, "EMAIL_EXISTS", "Email in use", "Choose another email address.")
        store.users_by_email.pop(old_email, None)
        store.users_by_email[body.email] = uid
        store.member_emails[uid] = body.email
        user_rec["email"] = body.email

    if body.full_name is not None:
        user_rec["full_name"] = body.full_name.strip()

    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_user(pg, user_rec)

    priv = _require_signing_key(request)
    token = issue_session_jwt(
        priv_pem=priv,
        issuer=request.app.state.jwt_issuer,
        user_id=principal.user_id,
        email=user_rec["email"],
        role=principal.role,
        tenant_id=principal.tenant_id,
    )
    _set_session_cookie(response, token, request)
    return {
        "user": _public_user(user_rec),
        "active_tenant_id": str(principal.tenant_id) if principal.tenant_id else None,
        "role": principal.role,
        "companies": list_user_companies(store, uid),
    }


@router.post("/change-password")
async def change_password(
    body: ChangePasswordRequest,
    request: Request,
    response: Response,
    principal: Principal = Depends(get_current_principal),
) -> dict[str, bool]:
    store = request.app.state.store
    uid = str(principal.user_id)
    user_rec = store.users_by_id.get(uid)
    if not user_rec or not verify_password(body.current_password, user_rec["password_hash"]):
        raise ProblemDetailError(401, "INVALID_PASSWORD", "Current password incorrect", "Verify your current password.")

    user_rec["password_hash"] = hash_password(body.new_password)
    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_user(pg, user_rec)

    # Rotate active session JWT smoothly after password change.
    priv = _require_signing_key(request)
    token = issue_session_jwt(
        priv_pem=priv,
        issuer=request.app.state.jwt_issuer,
        user_id=principal.user_id,
        email=user_rec["email"],
        role=principal.role,
        tenant_id=principal.tenant_id,
    )
    _set_session_cookie(response, token, request)
    return {"ok": True}


@router.post("/switch-company")
async def switch_company(
    body: SwitchCompanyRequest,
    request: Request,
    response: Response,
    principal: Principal = Depends(get_current_principal),
) -> dict[str, Any]:
    store = request.app.state.store
    uid = str(principal.user_id)
    role = store.memberships.get((body.tenant_id, uid))
    if role is None:
        raise ProblemDetailError(403, "FORBIDDEN", "No membership", "User does not belong to this company.")
    priv = _require_signing_key(request)
    token = issue_session_jwt(
        priv_pem=priv,
        issuer=request.app.state.jwt_issuer,
        user_id=principal.user_id,
        email=principal.email,
        role=role,
        tenant_id=uuid.UUID(body.tenant_id),
    )
    _set_session_cookie(response, token, request)
    return {
        "access_token": token,
        "active_tenant_id": body.tenant_id,
        "role": role,
        "companies": list_user_companies(store, uid),
    }
