import hashlib
import secrets
import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field

from app.auth.jwt_rbac import Principal, require_tenant_role
from app.routes.idempotency import check_idempotency, hash_payload, save_idempotency
from app.vault.envelope import encrypt_upstream_key
from app.vault.ssrf import validate_custom_base_url
from brim_shared.errors import ProblemDetailError

router = APIRouter(prefix="/api/v1", tags=["vault"])


class RouteTarget(BaseModel):
    vault_key_id: uuid.UUID
    model: str = Field(min_length=1, max_length=120)


class FallbackRouteTarget(RouteTarget):
    trigger_on: list[Literal["429", "5xx", "timeout"]] = Field(default_factory=lambda: ["429", "5xx", "timeout"])


class RoutingPolicy(BaseModel):
    mode: Literal["balanced", "economy", "flagship"] = "balanced"
    primary: RouteTarget
    economy: RouteTarget | None = None
    fallbacks: list[FallbackRouteTarget] = Field(default_factory=list)


class StoreVaultKeyRequest(BaseModel):
    provider: Literal["openai", "anthropic", "gemini", "groq", "azure_openai", "ollama", "mock"]
    label: str = Field(min_length=1, max_length=80)
    api_key: str = Field(min_length=6)
    custom_base_url: str | None = None


