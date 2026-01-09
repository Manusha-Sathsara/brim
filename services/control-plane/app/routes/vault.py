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


class CreateVirtualKeyRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    daily_cap_microcents: int = Field(ge=0)
    monthly_cap_microcents: int = Field(ge=0)
    rpm_limit: int = Field(default=600, ge=1)
    tpm_limit: int = Field(default=250_000, ge=100)
    loop_max_repeats: int = Field(default=6, ge=2)
    loop_window_seconds: int = Field(default=20, ge=5)
    semantic_cache_enabled: bool = True
    cache_ttl_seconds: int = Field(default=86400, ge=60)
    fail_open_recommended: bool = True
    routing_policy: RoutingPolicy


@router.post("/vault/keys", status_code=201)
async def store_vault_key(
    body: StoreVaultKeyRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
) -> dict[str, Any]:
    store = request.app.state.store
    tid = str(principal.tenant_id)
    tenant = store.tenants.get(tid)
    if not tenant or tenant["custody_mode"] != "ENVELOPE_VAULT":
        raise ProblemDetailError(
            403,
            "CUSTODY_MODE_FORBIDDEN",
            "Vault disabled",
            "Vault storage requires ENVELOPE_VAULT custody mode.",
        )

    req_hash = hash_payload({**body.model_dump(exclude={"api_key"}), "api_key_sha256": hashlib.sha256(body.api_key.encode()).hexdigest()})
    cached = check_idempotency(store, tid, "store_vault_key", idempotency_key, req_hash)
    if cached is not None:
        return cached

    if not request.app.state.kek_pub_pem:
        raise ProblemDetailError(503, "KEK_UNCONFIGURED", "Vault unavailable", "KEK public key not configured.")

    safe_url = None
    if body.custom_base_url:
        safe_url = await validate_custom_base_url(body.custom_base_url, allow_local=request.app.state.app_env == "local")

    key_id = uuid.uuid4()
    wrapped = encrypt_upstream_key(
        kek_pub_pem=request.app.state.kek_pub_pem,
        tenant_id=principal.tenant_id,  # type: ignore[arg-type]
        key_id=key_id,
        version=1,
        plaintext=body.api_key,
    )
    record = {
        "id": str(key_id),
        "tenant_id": tid,
        "provider": body.provider,
        "label": body.label,
        "masked_preview": wrapped.masked_preview,
        "kms_key_id": "local-rsa-v1",
        "wrapped_dek": wrapped.wrapped_dek,
        "ciphertext": wrapped.ciphertext,
        "nonce": wrapped.nonce,
        "key_version": wrapped.key_version,
        "custom_base_url": safe_url,
        "is_active": True,
    }
    store.vault_keys[str(key_id)] = record
    resp = {
        "id": record["id"],
        "provider": record["provider"],
        "label": record["label"],
        "masked_preview": record["masked_preview"],
        "is_active": True,
    }
    save_idempotency(store, tid, "store_vault_key", idempotency_key, req_hash, 201, resp)
    return resp


@router.get("/vault/keys")
async def list_vault_keys(
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "AUDITOR")),
) -> list[dict[str, Any]]:
    tid = str(principal.tenant_id)
    return [
        {"id": k["id"], "provider": k["provider"], "label": k["label"], "masked_preview": k["masked_preview"], "is_active": k["is_active"]}
        for k in request.app.state.store.vault_keys.values()
        if k["tenant_id"] == tid and k["is_active"]
    ]


@router.delete("/vault/keys/{key_id}", status_code=204)
async def delete_vault_key(
    key_id: str,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
) -> None:
    rec = request.app.state.store.vault_keys.get(key_id)
    if not rec or rec["tenant_id"] != str(principal.tenant_id):
        raise ProblemDetailError(404, "NOT_FOUND", "Key not found", "Vault key missing.")
    rec["is_active"] = False


@router.post("/virtual-keys", status_code=201)
async def create_virtual_key(
    body: CreateVirtualKeyRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
) -> dict[str, Any]:
    store = request.app.state.store
    tid = str(principal.tenant_id)
    req_hash = hash_payload(body.model_dump(mode="json"))
    cached = check_idempotency(store, tid, "create_virtual_key", idempotency_key, req_hash)
    if cached is not None:
        return cached

