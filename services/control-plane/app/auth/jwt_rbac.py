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


def generate_dev_jwks() -> tuple[bytes, bytes]:
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    priv_pem = priv.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    pub_pem = priv.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    return priv_pem, pub_pem


def get_current_principal(
    request: Request,
    authorization: str | None = Header(default=None),
) -> Principal:
    if not authorization or not authorization.startswith("Bearer "):
        raise ProblemDetailError(401, "UNAUTHORIZED", "Missing token", "Bearer token required.")
    token = authorization[7:].strip()
    pub_pem: bytes = request.app.state.jwt_pub_pem
    issuer: str = request.app.state.jwt_issuer
    try:
        claims = jwt.decode(token, pub_pem, algorithms=["RS256"], audience="brim-api", issuer=issuer)
        user_id = uuid.UUID(claims["sub"])
        tenant_id = uuid.UUID(claims["tenant_id"]) if claims.get("tenant_id") else None
        claim_role = claims["role"]
    except Exception as exc:
        raise ProblemDetailError(401, "UNAUTHORIZED", "Invalid token", "Token verification failed.") from exc

