from datetime import datetime, timezone
import hashlib
import secrets
from typing import Any, Literal
import uuid

from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel, Field, field_validator

from app.auth.jwt_rbac import Principal, require_tenant_role
from app.persistence import pg_delete_virtual_key, pg_upsert_vault_key, pg_upsert_virtual_key
from app.routes.idempotency import check_idempotency, hash_payload, save_idempotency
from app.vault.envelope import encrypt_upstream_key
from app.vault.ssrf import validate_custom_base_url
from brim_shared.errors import ProblemDetailError

router = APIRouter(prefix="/api/v1", tags=["vault"])
MAX_MICROCENTS_CAP = 100_000_000_000_000  # $1,000,000 upper guard within Postgres BIGINT


def _strip_required(v: str, label: str) -> str:
    c = v.strip()
    if not c:
        raise ValueError(f"{label} cannot be empty.")
    return c


class RouteTarget(BaseModel):
    vault_key_id: uuid.UUID
    model: str = Field(min_length=1, max_length=120)


class FallbackRouteTarget(RouteTarget):
    trigger_on: list[Literal["429", "5xx", "timeout"]] = Field(default_factory=lambda: ["429", "5xx", "timeout"])


class RoutingPolicy(BaseModel):
    mode: Literal["balanced", "economy", "flagship"] = "balanced"
    primary: RouteTarget
    economy: RouteTarget | None = None
    fallbacks: list[FallbackRouteTarget] = Field(default_factory=list, max_length=5)


class StoreVaultKeyRequest(BaseModel):
    provider: Literal["openai", "anthropic", "gemini", "groq", "azure_openai", "ollama", "mock"]
    label: str = Field(min_length=1, max_length=80)
    api_key: str = Field(min_length=6, max_length=4096)
    custom_base_url: str | None = Field(default=None, max_length=512)

    @field_validator("label")
    @classmethod
    def check_label(cls, v: str) -> str:
        return _strip_required(v, "Label")

    @field_validator("api_key")
    @classmethod
    def check_api_key(cls, v: str) -> str:
        return _strip_required(v, "API Key")


class UpdateVaultKeyRequest(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=80)
    api_key: str | None = Field(default=None, min_length=6, max_length=4096)
    custom_base_url: str | None = Field(default=None, max_length=512)

    @field_validator("label")
    @classmethod
    def check_label(cls, v: str | None) -> str | None:
        return _strip_required(v, "Label") if v is not None else None


class CreateVirtualKeyRequest(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    daily_cap_microcents: int = Field(ge=0, le=MAX_MICROCENTS_CAP)
    monthly_cap_microcents: int = Field(ge=0, le=MAX_MICROCENTS_CAP)
    rpm_limit: int = Field(default=600, ge=1, le=100_000)
    tpm_limit: int = Field(default=250_000, ge=100, le=50_000_000)
    loop_max_repeats: int = Field(default=6, ge=2, le=1_000)
    loop_window_seconds: int = Field(default=20, ge=5, le=3_600)
    semantic_cache_enabled: bool = True
    cache_ttl_seconds: int = Field(default=86400, ge=60, le=2_592_000)
    fail_open_recommended: bool = True
    expires_at: datetime | None = None
    routing_policy: RoutingPolicy

    @field_validator("name")
    @classmethod
    def check_name(cls, v: str) -> str:
        return _strip_required(v, "Key Name")


class UpdateVirtualKeyRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    daily_cap_microcents: int | None = Field(default=None, ge=0, le=MAX_MICROCENTS_CAP)
    monthly_cap_microcents: int | None = Field(default=None, ge=0, le=MAX_MICROCENTS_CAP)
    rpm_limit: int | None = Field(default=None, ge=1, le=100_000)
    tpm_limit: int | None = Field(default=None, ge=100, le=50_000_000)
    loop_max_repeats: int | None = Field(default=None, ge=2, le=1_000)
    loop_window_seconds: int | None = Field(default=None, ge=5, le=3_600)
    semantic_cache_enabled: bool | None = None
    cache_ttl_seconds: int | None = Field(default=None, ge=60, le=2_592_000)
    fail_open_recommended: bool | None = None
    expires_at: datetime | None = None
    is_revoked: bool | None = None
    routing_policy: RoutingPolicy | None = None

    @field_validator("name")
    @classmethod
    def check_name(cls, v: str | None) -> str | None:
        return _strip_required(v, "Key Name") if v is not None else None


def _verify_routing_policy_vault_ownership(store: Any, tid: str, policy: RoutingPolicy) -> None:
    targets = [policy.primary]
    if policy.economy is not None:
        targets.append(policy.economy)
    targets.extend(policy.fallbacks)
    for t in targets:
        vkey = store.vault_keys.get(str(t.vault_key_id))
        if not vkey or vkey["tenant_id"] != tid or not vkey["is_active"]:
            raise ProblemDetailError(400, "INVALID_VAULT_KEY", "Invalid vault reference", "Referenced vault key does not exist in active workspace.")


def _serialize_virtual_key(vk: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": vk["id"],
        "name": vk["name"],
        "key_prefix": vk["key_prefix"],
        "daily_cap_microcents": vk["daily_cap_microcents"],
        "monthly_cap_microcents": vk["monthly_cap_microcents"],
        "rpm_limit": vk.get("rpm_limit", 600),
        "tpm_limit": vk.get("tpm_limit", 250_000),
        "loop_max_repeats": vk["loop_max_repeats"],
        "loop_window_seconds": vk["loop_window_seconds"],
        "semantic_cache_enabled": vk["semantic_cache_enabled"],
        "cache_ttl_seconds": vk.get("cache_ttl_seconds", 86400),
        "fail_open_recommended": vk["fail_open_recommended"],
        "routing_policy": vk.get("routing_policy"),
        "is_revoked": vk["is_revoked"],
        "expires_at": vk.get("expires_at"),
        "rotated_at": vk.get("rotated_at"),
    }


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
        raise ProblemDetailError(403, "CUSTODY_MODE_FORBIDDEN", "Vault disabled", "Vault storage requires ENVELOPE_VAULT custody mode.")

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
    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_vault_key(pg, record, str(principal.user_id))

    resp = {
        "id": record["id"],
        "provider": record["provider"],
        "label": record["label"],
        "masked_preview": record["masked_preview"],
        "custom_base_url": record["custom_base_url"],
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
        {
            "id": k["id"],
            "provider": k["provider"],
            "label": k["label"],
            "masked_preview": k["masked_preview"],
            "custom_base_url": k.get("custom_base_url"),
            "is_active": k["is_active"],
        }
        for k in request.app.state.store.vault_keys.values()
        if k["tenant_id"] == tid and k["is_active"]
    ]


@router.patch("/vault/keys/{key_id}")
async def update_vault_key(
    key_id: str,
    body: UpdateVaultKeyRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
) -> dict[str, Any]:
    store = request.app.state.store
    rec = store.vault_keys.get(key_id)
    tid = str(principal.tenant_id)
    if not rec or rec["tenant_id"] != tid or not rec["is_active"]:
        raise ProblemDetailError(404, "NOT_FOUND", "Key not found", "Vault key missing.")

    # H-1 security invariant: changing upstream URL requires re-entering the upstream API key to prevent secret exfiltration.
    if body.custom_base_url is not None and body.custom_base_url != (rec.get("custom_base_url") or "") and not body.api_key:
        raise ProblemDetailError(400, "REKEY_REQUIRED", "Re-enter API key", "Supply api_key when changing custom_base_url.")

    if body.label is not None:
        rec["label"] = body.label
    if body.custom_base_url is not None:
        rec["custom_base_url"] = (
            await validate_custom_base_url(body.custom_base_url, allow_local=request.app.state.app_env == "local")
            if body.custom_base_url.strip()
            else None
        )
    if body.api_key is not None:
        if not request.app.state.kek_pub_pem:
            raise ProblemDetailError(503, "KEK_UNCONFIGURED", "Vault unavailable", "KEK public key not configured.")
        next_ver = int(rec.get("key_version", 1)) + 1
        wrapped = encrypt_upstream_key(
            kek_pub_pem=request.app.state.kek_pub_pem,
            tenant_id=principal.tenant_id,  # type: ignore[arg-type]
            key_id=uuid.UUID(key_id),
            version=next_ver,
            plaintext=body.api_key.strip(),
        )
        rec["masked_preview"] = wrapped.masked_preview
        rec["wrapped_dek"] = wrapped.wrapped_dek
        rec["ciphertext"] = wrapped.ciphertext
        rec["nonce"] = wrapped.nonce
        rec["key_version"] = wrapped.key_version

    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_vault_key(pg, rec, str(principal.user_id))
    return {
        "id": rec["id"],
        "provider": rec["provider"],
        "label": rec["label"],
        "masked_preview": rec["masked_preview"],
        "custom_base_url": rec.get("custom_base_url"),
        "is_active": rec["is_active"],
    }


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
    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_vault_key(pg, rec, str(principal.user_id))


@router.get("/virtual-keys")
async def list_virtual_keys(
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR")),
) -> list[dict[str, Any]]:
    tid = str(principal.tenant_id)
    return [
        _serialize_virtual_key(vk)
        for vk in request.app.state.store.virtual_keys.values()
        if vk["tenant_id"] == tid
    ]


@router.post("/virtual-keys", status_code=201)
async def create_virtual_key(
    body: CreateVirtualKeyRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
) -> dict[str, Any]:
    store = request.app.state.store
    tid = str(principal.tenant_id)
    tenant = store.tenants.get(tid)
    if tenant and tenant.get("custody_mode") == "ENVELOPE_VAULT":
        _verify_routing_policy_vault_ownership(store, tid, body.routing_policy)

    if body.daily_cap_microcents > body.monthly_cap_microcents:
        raise ProblemDetailError(422, "INVALID_CAPS", "Invalid cap bounds", "Daily cap cannot exceed monthly cap.")

    req_hash = hash_payload(body.model_dump(mode="json"))
    cached = check_idempotency(store, tid, "create_virtual_key", idempotency_key, req_hash)
    if cached is not None:
        return cached

    raw_vk = f"brm_vk_{secrets.token_urlsafe(24)}"
    vk_sha = hashlib.sha256(raw_vk.encode()).hexdigest()
    vk_id = str(uuid.uuid4())
    record = {
        "id": vk_id,
        "tenant_id": tid,
        "name": body.name,
        "key_prefix": raw_vk[:12],
        "key_sha256": vk_sha,
        "daily_cap_microcents": body.daily_cap_microcents,
        "monthly_cap_microcents": body.monthly_cap_microcents,
        "rpm_limit": body.rpm_limit,
        "tpm_limit": body.tpm_limit,
        "loop_max_repeats": body.loop_max_repeats,
        "loop_window_seconds": body.loop_window_seconds,
        "semantic_cache_enabled": body.semantic_cache_enabled,
        "cache_ttl_seconds": body.cache_ttl_seconds,
        "fail_open_recommended": body.fail_open_recommended,
        "routing_policy": body.routing_policy.model_dump(mode="json"),
        "is_revoked": False,
        "expires_at": body.expires_at.isoformat() if body.expires_at else None,
        "rotated_at": None,
    }
    store.virtual_keys[vk_id] = record
    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_virtual_key(pg, record)
    save_idempotency(store, tid, "create_virtual_key", idempotency_key, req_hash, 201, {"id": vk_id, "name": body.name, "key_prefix": record["key_prefix"]})
    return {"id": vk_id, "name": body.name, "virtual_key": raw_vk, "key_prefix": record["key_prefix"]}


@router.patch("/virtual-keys/{vk_id}")
async def update_virtual_key(
    vk_id: str,
    body: UpdateVirtualKeyRequest,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS")),
) -> dict[str, Any]:
    store = request.app.state.store
    rec = store.virtual_keys.get(vk_id)
    tid = str(principal.tenant_id)
    if not rec or rec["tenant_id"] != tid:
        raise ProblemDetailError(404, "NOT_FOUND", "Virtual key not found", "Virtual key missing.")

    # H-4 guard: FINOPS may adjust spend caps or pause (is_revoked=True), not alter routing/rate limits or un-revoke.
    if principal.role == "FINOPS":
        disallowed = [
            f
            for f in ("name", "rpm_limit", "tpm_limit", "loop_max_repeats", "loop_window_seconds", "semantic_cache_enabled", "cache_ttl_seconds", "fail_open_recommended", "expires_at", "routing_policy")
            if getattr(body, f) is not None
        ]
        if body.is_revoked is False or disallowed:
            raise ProblemDetailError(403, "FORBIDDEN", "FinOps scope exceeded", "FinOps role can only update spending caps or pause keys.")

    if body.routing_policy is not None:
        tenant = store.tenants.get(tid)
        if tenant and tenant.get("custody_mode") == "ENVELOPE_VAULT":
            _verify_routing_policy_vault_ownership(store, tid, body.routing_policy)

    new_daily = body.daily_cap_microcents if body.daily_cap_microcents is not None else rec["daily_cap_microcents"]
    new_monthly = body.monthly_cap_microcents if body.monthly_cap_microcents is not None else rec["monthly_cap_microcents"]
    if new_daily > new_monthly:
        raise ProblemDetailError(422, "INVALID_CAPS", "Invalid cap bounds", "Daily cap cannot exceed monthly cap.")

    for field_name in (
        "name",
        "daily_cap_microcents",
        "monthly_cap_microcents",
        "rpm_limit",
        "tpm_limit",
        "loop_max_repeats",
        "loop_window_seconds",
        "semantic_cache_enabled",
        "cache_ttl_seconds",
        "fail_open_recommended",
    ):
        val = getattr(body, field_name)
        if val is not None:
            rec[field_name] = val
    if body.expires_at is not None:
        rec["expires_at"] = body.expires_at.isoformat()
    if body.routing_policy is not None:
        rec["routing_policy"] = body.routing_policy.model_dump(mode="json")
    if body.is_revoked is not None:
        rec["is_revoked"] = body.is_revoked
        if request.app.state.redis is not None:
            if body.is_revoked:
                await request.app.state.redis.set(f"brm:revoked:{rec['key_sha256']}", "1")
            else:
                await request.app.state.redis.delete(f"brm:revoked:{rec['key_sha256']}")

    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_virtual_key(pg, rec)
    return _serialize_virtual_key(rec)


@router.post("/virtual-keys/{vk_id}/rotate")
async def rotate_virtual_key(
    vk_id: str,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
) -> dict[str, Any]:
    rec = request.app.state.store.virtual_keys.get(vk_id)
    if not rec or rec["tenant_id"] != str(principal.tenant_id):
        raise ProblemDetailError(404, "NOT_FOUND", "Virtual key not found", "Virtual key missing.")

    old_sha = rec["key_sha256"]
    if request.app.state.redis is not None:
        await request.app.state.redis.set(f"brm:revoked:{old_sha}", "1")

    raw_vk = f"brm_vk_{secrets.token_urlsafe(24)}"
    rec["key_prefix"] = raw_vk[:12]
    rec["key_sha256"] = hashlib.sha256(raw_vk.encode()).hexdigest()
    rec["is_revoked"] = False
    rec["rotated_at"] = datetime.now(timezone.utc).isoformat()

    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_virtual_key(pg, rec)
    return {
        **_serialize_virtual_key(rec),
        "virtual_key": raw_vk,
    }


@router.post("/virtual-keys/{vk_id}/revoke")
async def revoke_virtual_key(
    vk_id: str,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN", "FINOPS")),
) -> dict[str, Any]:
    rec = request.app.state.store.virtual_keys.get(vk_id)
    if not rec or rec["tenant_id"] != str(principal.tenant_id):
        raise ProblemDetailError(404, "NOT_FOUND", "Virtual key not found", "Virtual key missing.")
    rec["is_revoked"] = True
    if request.app.state.redis is not None:
        await request.app.state.redis.set(f"brm:revoked:{rec['key_sha256']}", "1")
    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_upsert_virtual_key(pg, rec)
    return {"id": vk_id, "is_revoked": True}


@router.delete("/virtual-keys/{vk_id}", status_code=204)
async def delete_virtual_key(
    vk_id: str,
    request: Request,
    principal: Principal = Depends(require_tenant_role("OWNER", "ADMIN")),
) -> None:
    store = request.app.state.store
    rec = store.virtual_keys.get(vk_id)
    tid = str(principal.tenant_id)
    if not rec or rec["tenant_id"] != tid:
        raise ProblemDetailError(404, "NOT_FOUND", "Virtual key not found", "Virtual key missing.")
    if request.app.state.redis is not None:
        await request.app.state.redis.set(f"brm:revoked:{rec['key_sha256']}", "1")
    store.virtual_keys.pop(vk_id, None)
    pg = getattr(request.app.state, "pg_session_factory", None)
    await pg_delete_virtual_key(pg, tid, vk_id)
