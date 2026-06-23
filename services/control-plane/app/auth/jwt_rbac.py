from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import uuid
from typing import Callable

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel

from brim_shared.errors import ProblemDetailError

ROLES = {"OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR"}


@dataclass(frozen=True)
class Principal:
    user_id: uuid.UUID
    tenant_id: uuid.UUID | None
    role: str
    email: str
    jti: str = ""
    iat: float = 0.0
    exp: int = 0


def generate_dev_jwks() -> tuple[bytes, bytes]:
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    priv_pem = priv.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    pub_pem = priv.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    return priv_pem, pub_pem


def issue_session_jwt(
    priv_pem: bytes,
    issuer: str,
    user_id: uuid.UUID,
    email: str,
    role: str = "OWNER",
    tenant_id: uuid.UUID | None = None,
) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "jti": str(uuid.uuid4()),
        "iss": issuer,
        "aud": "brim-api",
        "sub": str(user_id),
        "email": email,
        "role": role,
        "tenant_id": str(tenant_id) if tenant_id else None,
        "iat": round(now.timestamp(), 6),
        "exp": int((now + timedelta(hours=8)).timestamp()),
    }
    return jwt.encode(payload, priv_pem, algorithm="RS256")


async def get_current_principal(
    request: Request,
    authorization: str | None = Header(default=None),
) -> Principal:
    token = ""
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:].strip()
    elif request.cookies.get("brim_session"):
        token = str(request.cookies.get("brim_session", "")).strip()

    if not token:
        raise ProblemDetailError(401, "UNAUTHORIZED", "Missing token", "Authentication required.")
    pub_pem: bytes = request.app.state.jwt_pub_pem
    issuer: str = request.app.state.jwt_issuer
    try:
        claims = jwt.decode(token, pub_pem, algorithms=["RS256"], audience="brim-api", issuer=issuer)
        user_id = uuid.UUID(claims["sub"])
        tenant_id = uuid.UUID(claims["tenant_id"]) if claims.get("tenant_id") else None
        claim_role = claims["role"]
        jti = str(claims.get("jti", ""))
        iat = float(claims.get("iat", 0.0))
        exp = int(claims.get("exp", 0))
    except Exception as exc:
        raise ProblemDetailError(401, "UNAUTHORIZED", "Invalid token", "Token verification failed.") from exc

    store = request.app.state.store
    if jti and jti in store.revoked_jtis:
        raise ProblemDetailError(401, "SESSION_REVOKED", "Session logged out", "Please log in again.")
    revoked_before = store.user_revoked_before.get(str(user_id))
    if revoked_before is not None and iat < revoked_before:
        raise ProblemDetailError(401, "SESSION_REVOKED", "Session invalidated", "All sessions were signed out.")

    # Multi-replica revocation lookup via shared Redis when available.
    redis_client = getattr(request.app.state, "redis", None)
    if redis_client is not None:
        if jti and await redis_client.exists(f"brm:revoked_jti:{jti}"):
            raise ProblemDetailError(401, "SESSION_REVOKED", "Session logged out", "Please log in again.")
        shared_urev = await redis_client.get(f"brm:urev:{user_id}")
        if shared_urev is not None and iat < float(shared_urev):
            raise ProblemDetailError(401, "SESSION_REVOKED", "Session invalidated", "All sessions were signed out.")

    if tenant_id is not None:
        memberships = store.memberships
        db_role = memberships.get((str(tenant_id), str(user_id)))
        if db_role is None:
            raise ProblemDetailError(403, "FORBIDDEN", "No tenant membership", "User is not a member of this tenant.")
        claim_role = db_role

    return Principal(
        user_id=user_id,
        tenant_id=tenant_id,
        role=claim_role,
        email=claims.get("email", ""),
        jti=jti,
        iat=iat,
        exp=exp,
    )


def require_role(*allowed_roles: str) -> Callable[[Principal], Principal]:
    def _dep(principal: Principal = Depends(get_current_principal)) -> Principal:
        if principal.role not in allowed_roles:
            raise ProblemDetailError(403, "FORBIDDEN", "Insufficient permissions", f"Role {principal.role} disallowed.")
        return principal

    return _dep


def require_tenant_role(*allowed_roles: str) -> Callable[[Principal], Principal]:
    def _dep(principal: Principal = Depends(require_role(*allowed_roles))) -> Principal:
        if principal.tenant_id is None:
            raise ProblemDetailError(400, "TENANT_REQUIRED", "Missing tenant", "Token must be scoped to a tenant.")
        return principal

    return _dep


class DevTokenRequest(BaseModel):
    email: str
    role: str = "ADMIN"
    tenant_id: str | None = None


def build_dev_auth_router(_priv_pem: bytes | None = None) -> APIRouter:
    router = APIRouter(tags=["dev-auth"])

    @router.post("/dev/token")
    async def issue_dev_token(body: DevTokenRequest, request: Request) -> dict[str, str]:
        if body.role not in ROLES:
            raise ProblemDetailError(422, "INVALID_ROLE", "Unknown role", f"Role must be one of {sorted(ROLES)}.")
        priv = getattr(request.app.state, "jwt_priv_pem", b"") or _priv_pem or b""
        now = datetime.now(timezone.utc)
        sub = str(uuid.uuid5(uuid.NAMESPACE_DNS, body.email))
        payload = {
            "jti": str(uuid.uuid4()),
            "iss": request.app.state.jwt_issuer,
            "aud": "brim-api",
            "sub": sub,
            "email": body.email,
            "role": body.role,
            "tenant_id": body.tenant_id,
            "iat": round(now.timestamp(), 6),
            "exp": int((now + timedelta(hours=8)).timestamp()),
        }
        return {"access_token": jwt.encode(payload, priv, algorithm="RS256"), "token_type": "Bearer"}

    return router
