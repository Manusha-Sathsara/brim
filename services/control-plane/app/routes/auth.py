from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, Request, Response
from pydantic import BaseModel, Field

from app.auth.jwt_rbac import Principal, get_current_principal, issue_session_jwt
from app.auth.passwords import hash_password, verify_password
from app.routes.tenants import create_company_record, list_user_companies
from brim_shared.errors import ProblemDetailError

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=4, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    company_name: str | None = Field(default=None, min_length=2, max_length=100)
    custody_mode: Literal["ZERO_CUSTODY", "ENVELOPE_VAULT", "BYOC_SELF_HOSTED"] = "ENVELOPE_VAULT"


class LoginRequest(BaseModel):
    email: str = Field(min_length=4, max_length=200)
    password: str = Field(min_length=1, max_length=128)
    tenant_id: str | None = None


class SwitchCompanyRequest(BaseModel):
    tenant_id: str


def _set_session_cookie(response: Response, token: str, app_env: str) -> None:
    response.set_cookie(
        key="brim_session",
        value=token,
        httponly=True,
        samesite="lax",
        secure=(app_env == "production"),
        max_age=8 * 3600,
        path="/",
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
    email_norm = body.email.strip().lower()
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

    active_tid: uuid.UUID | None = None
    if body.company_name:
        company = create_company_record(
            store=store,
            owner_id=str(uid),
            owner_email=email_norm,
            name=body.company_name.strip(),
            custody_mode=body.custody_mode,
        )
        active_tid = uuid.UUID(company["id"])

    token = issue_session_jwt(
        priv_pem=priv,
        issuer=request.app.state.jwt_issuer,
        user_id=uid,
        email=email_norm,
        role="OWNER",
        tenant_id=active_tid,
    )
    _set_session_cookie(response, token, request.app.state.app_env)
    return {
        "access_token": token,
        "user": _public_user(user_rec),
        "active_tenant_id": str(active_tid) if active_tid else None,
        "companies": list_user_companies(store, str(uid)),
    }


@router.post("/login")
async def login_user(body: LoginRequest, request: Request, response: Response) -> dict[str, Any]:
    store = request.app.state.store
    email_norm = body.email.strip().lower()
    uid_str = store.users_by_email.get(email_norm)
    user_rec = store.users_by_id.get(uid_str) if uid_str else None
    if not user_rec or not verify_password(body.password, user_rec["password_hash"]):
        raise ProblemDetailError(401, "INVALID_CREDENTIALS", "Invalid email or password", "Check credentials and retry.")

