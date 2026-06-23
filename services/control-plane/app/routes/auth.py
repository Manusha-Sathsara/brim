import asyncio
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
COMMON_WEAK_PASSWORDS = {
    "password",
    "password1",
    "password123",
    "12345678",
    "123456789",
    "qwerty123",
    "qwertyui",
    "admin123",
    "letmein1",
    "welcome1",
}


def _normalize_email(email: str) -> str:
    norm = email.strip().lower()
    if len(norm) > 200 or not EMAIL_RE.match(norm):
        raise ValueError("Enter a valid email address.")
    return norm


def _strip_non_empty(val: str, min_len: int, field_label: str) -> str:
    cleaned = val.strip()
    if len(cleaned) < min_len:
        raise ValueError(f"{field_label} must be at least {min_len} non-space characters.")
    return cleaned


def _validate_strong_password(pw: str) -> str:
    if len(pw) < 8 or len(pw) > 128:
        raise ValueError("Password must be 8 to 128 characters.")
    if pw.strip() != pw or len(pw.strip()) < 8:
        raise ValueError("Password cannot start or end with spaces.")
    if pw.lower() in COMMON_WEAK_PASSWORDS:
        raise ValueError("Choose a less common password.")
    classes = sum(
        [
            any("a" <= c <= "z" for c in pw),
            any("A" <= c <= "Z" for c in pw),
            any("0" <= c <= "9" for c in pw),
            any(not c.isalnum() for c in pw),
        ]
    )
    if classes < 2:
        raise ValueError("Password must mix at least two of: letters, numbers, or symbols.")
    return pw


async def _enforce_rate_limit(request: Request, action: str, key_suffix: str, limit: int = 15, window_s: int = 60) -> None:
    ip = (request.client.host if request.client else "unknown") or "unknown"
    bucket_key = f"brm:rl:{action}:{ip}:{key_suffix}"
    redis_client = getattr(request.app.state, "redis", None)
    if redis_client is not None:
        try:
            cnt = await redis_client.incr(bucket_key)
            if cnt == 1:
                await redis_client.expire(bucket_key, window_s)
            if cnt > limit:
                raise ProblemDetailError(429, "RATE_LIMITED", "Too many attempts", "Wait a minute before retrying.")
            return
        except ProblemDetailError:
            raise
        except Exception:
            pass

    store = request.app.state.store
    now = datetime.now(timezone.utc).timestamp()
    entries = [t for t in store.auth_rate_buckets.get(bucket_key, []) if now - t < window_s]
    if len(entries) >= limit:
        raise ProblemDetailError(429, "RATE_LIMITED", "Too many attempts", "Wait a minute before retrying.")
    entries.append(now)
    store.auth_rate_buckets[bucket_key] = entries


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    company_name: str | None = Field(default=None, min_length=2, max_length=100)
    custody_mode: Literal["ZERO_CUSTODY", "ENVELOPE_VAULT", "BYOC_SELF_HOSTED"] = "ENVELOPE_VAULT"

    @field_validator("full_name")
    @classmethod
    def check_full_name(cls, v: str) -> str:
        return _strip_non_empty(v, 2, "Full Name")

    @field_validator("company_name")
    @classmethod
    def check_company_name(cls, v: str | None) -> str | None:
        return _strip_non_empty(v, 2, "Company Name") if v is not None else None

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return _normalize_email(v)

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return _validate_strong_password(v)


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
    current_password: str | None = Field(default=None, min_length=1, max_length=128)

    @field_validator("full_name")
    @classmethod
    def check_full_name(cls, v: str | None) -> str | None:
        return _strip_non_empty(v, 2, "Full Name") if v is not None else None

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str | None) -> str | None:
        return _normalize_email(v) if v is not None else None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def check_new_password(cls, v: str) -> str:
        return _validate_strong_password(v)


def _cookie_secure(request: Request) -> bool:
    return getattr(request.app.state, "app_env", "local") == "production"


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


@router.post("/register", status_code=201)
async def register_user(body: RegisterRequest, request: Request, response: Response) -> dict[str, Any]:
    store = request.app.state.store
    email_norm = body.email
    await _enforce_rate_limit(request, "register", "global", limit=15, window_s=60)
    if email_norm in store.users_by_email:
        raise ProblemDetailError(409, "EMAIL_EXISTS", "Email already registered", "Log in or use another work email.")

    priv = _require_signing_key(request)
    pw_hash = await asyncio.to_thread(hash_password, body.password)
    uid = uuid.uuid4()
    user_rec = {
        "id": str(uid),
        "full_name": body.full_name,
        "email": email_norm,
        "password_hash": pw_hash,
    }
    store.users_by_id[str(uid)] = user_rec
    store.users_by_email[email_norm] = str(uid)
    store.member_emails[str(uid)] = email_norm

    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_user(pg, user_rec, claim_invites=False)

    active_tid: uuid.UUID | None = None
    active_role = "OWNER"
    if body.company_name:
        company = create_company_record(
            store=store,
            owner_id=str(uid),
            owner_email=email_norm,
            name=body.company_name,
            custody_mode=body.custody_mode,
        )
        await pg_upsert_tenant_and_owner(pg, company, str(uid), email_norm)
        active_tid = uuid.UUID(company["id"])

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
    await _enforce_rate_limit(request, "login", email_norm, limit=12, window_s=60)

    uid_str = store.users_by_email.get(email_norm)
    user_rec = store.users_by_id.get(uid_str) if uid_str else None
    pw_ok = await asyncio.to_thread(verify_password, body.password, user_rec["password_hash"]) if user_rec else False
    if not user_rec or not pw_ok:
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
    user_rec = store.users_by_id.get(uid)
    if not user_rec:
        raise ProblemDetailError(401, "UNAUTHORIZED", "Account missing", "Please sign in again.")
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
async def logout_user(request: Request, response: Response) -> dict[str, bool]:
    store = request.app.state.store
    pg = getattr(request.app.state, "pg_session_factory", None)
    redis_client = getattr(request.app.state, "redis", None)
    try:
        principal = await get_current_principal(request, request.headers.get("authorization"))
        if principal.jti:
            exp_ts = float(principal.exp or (datetime.now(timezone.utc).timestamp() + 8 * 3600))
            store.revoked_jtis[principal.jti] = exp_ts
            if redis_client is not None:
                ttl = max(1, int(exp_ts - datetime.now(timezone.utc).timestamp()))
                await redis_client.setex(f"brm:revoked_jti:{principal.jti}", ttl, "1")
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
    redis_client = getattr(request.app.state, "redis", None)
    now_ts = round(datetime.now(timezone.utc).timestamp(), 6)
    store.user_revoked_before[str(principal.user_id)] = now_ts
    if redis_client is not None:
        await redis_client.setex(f"brm:urev:{principal.user_id}", 8 * 3600, str(now_ts))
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
        if not body.current_password or not await asyncio.to_thread(verify_password, body.current_password, user_rec["password_hash"]):
            raise ProblemDetailError(403, "PASSWORD_REQUIRED", "Password confirmation required", "Confirm your current password to change email.")
        if body.email in store.users_by_email and store.users_by_email[body.email] != uid:
            raise ProblemDetailError(409, "EMAIL_EXISTS", "Email in use", "Choose another email address.")
        store.users_by_email.pop(old_email, None)
        store.users_by_email[body.email] = uid
        store.member_emails[uid] = body.email
        user_rec["email"] = body.email

    if body.full_name is not None:
        user_rec["full_name"] = body.full_name

    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_user(pg, user_rec, claim_invites=False)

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
    await _enforce_rate_limit(request, "change-password", uid, limit=8, window_s=60)
    user_rec = store.users_by_id.get(uid)
    pw_ok = await asyncio.to_thread(verify_password, body.current_password, user_rec["password_hash"]) if user_rec else False
    if not user_rec or not pw_ok:
        raise ProblemDetailError(401, "INVALID_PASSWORD", "Current password incorrect", "Verify your current password.")
    if body.new_password == body.current_password:
        raise ProblemDetailError(422, "SAME_PASSWORD", "Choose a different password", "New password must differ from current password.")

    user_rec["password_hash"] = await asyncio.to_thread(hash_password, body.new_password)
    pg = getattr(request.app.state, "pg_session_factory", None)
    redis_client = getattr(request.app.state, "redis", None)
    await pg_upsert_user(pg, user_rec, claim_invites=False)

    # Revoke all older sessions cleanly before issuing the new replacement cookie.
    now_ts = round(datetime.now(timezone.utc).timestamp(), 6)
    store.user_revoked_before[uid] = now_ts
    if redis_client is not None:
        await redis_client.setex(f"brm:urev:{uid}", 8 * 3600, str(now_ts))
    await pg_revoke_all_user_sessions(pg, uid, now_ts)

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
