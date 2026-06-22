"""PostgreSQL write-through and startup hydration for control-plane auth, tenants, and keys."""
from datetime import datetime, timezone
import json
from typing import Any
import uuid

from sqlalchemy import text

from app.auth.jwt_rbac import generate_dev_jwks


async def ensure_signing_keys(pg_session_factory: Any, default_id: str = "active-session-jwt") -> tuple[bytes, bytes] | None:
    """Load or atomically initialize persistent RS256 signing keys in PostgreSQL."""
    if pg_session_factory is None:
        return None
    priv_pem, pub_pem = generate_dev_jwks()
    try:
        async with pg_session_factory() as session:
            async with session.begin():
                await session.execute(
                    text(
                        """
                        INSERT INTO system_signing_keys (id, private_pem, public_pem)
                        VALUES (:id, :priv, :pub)
                        ON CONFLICT (id) DO NOTHING
                        """
                    ),
                    {"id": default_id, "priv": priv_pem.decode("utf-8"), "pub": pub_pem.decode("utf-8")},
                )
                row = (
                    await session.execute(
                        text("SELECT private_pem, public_pem FROM system_signing_keys WHERE id = :id"),
                        {"id": default_id},
                    )
                ).fetchone()
            if row:
                return str(row[0]).encode("utf-8"), str(row[1]).encode("utf-8")
    except Exception:
        return None
    return priv_pem, pub_pem


async def hydrate_store_from_pg(pg_session_factory: Any, store: Any) -> None:
    """Populate InMemoryStore from PostgreSQL on control-plane boot."""
    if pg_session_factory is None:
        return
    try:
        async with pg_session_factory() as session:
            users_rows = (
                await session.execute(
                    text(
                        """
                        SELECT id::text, email, COALESCE(full_name, ''), password_hash
                        FROM users
                        WHERE password_hash IS NOT NULL
                        """
                    )
                )
            ).fetchall()
            for uid, email, full_name, pw_hash in users_rows:
                email_norm = str(email).strip().lower()
                store.users_by_id[uid] = {
                    "id": uid,
                    "full_name": full_name,
                    "email": email_norm,
                    "password_hash": pw_hash,
                }
                store.users_by_email[email_norm] = uid
                store.member_emails[uid] = email_norm

            tenant_rows = (
                await session.execute(
                    text(
                        """
                        SELECT id::text, slug, name, custody_mode, payload_retention_enabled
                        FROM tenants
                        """
                    )
                )
            ).fetchall()
            for tid, slug, name, custody_mode, payload_ret in tenant_rows:
                store.tenants[tid] = {
                    "id": tid,
                    "slug": slug,
                    "name": name,
                    "custody_mode": custody_mode,
                    "payload_retention_enabled": bool(payload_ret),
                }
                store.slugs.add(slug)

            for uid in list(store.users_by_id.keys()):
                comp_rows = (
                    await session.execute(
                        text("SELECT tenant_id::text, role FROM get_user_companies(:uid)"),
                        {"uid": uid},
                    )
                ).fetchall()
                for tid, role in comp_rows:
                    store.memberships[(tid, uid)] = role

            # Load tenant-scoped invites, vault_keys, and virtual_keys under RLS context per tenant.
            for tid in list(store.tenants.keys()):
                async with session.begin():
                    await session.execute(text("SELECT set_config('app.current_tenant', :tid, true)"), {"tid": tid})
                    inv_rows = (
                        await session.execute(
                            text("SELECT email, role FROM pending_invites WHERE tenant_id = :tid"),
                            {"tid": tid},
                        )
                    ).fetchall()
                    for em, role in inv_rows:
                        store.pending_invites[(tid, str(em).lower())] = role

                    vk_vault_rows = (
                        await session.execute(
                            text(
                                """
                                SELECT id::text, provider, label, masked_preview, kms_key_id,
                                       wrapped_dek, ciphertext, nonce, key_version, custom_base_url, is_active
                                FROM vault_keys
                                WHERE tenant_id = :tid
                                """
                            ),
                            {"tid": tid},
                        )
                    ).fetchall()
                    for row in vk_vault_rows:
                        store.vault_keys[row[0]] = {
                            "id": row[0],
                            "tenant_id": tid,
                            "provider": row[1],
                            "label": row[2],
                            "masked_preview": row[3],
                            "kms_key_id": row[4],
                            "wrapped_dek": bytes(row[5]),
                            "ciphertext": bytes(row[6]),
                            "nonce": bytes(row[7]),
                            "key_version": int(row[8]),
                            "custom_base_url": row[9],
                            "is_active": bool(row[10]),
                        }

                    vkeys_rows = (
                        await session.execute(
                            text(
                                """
                                SELECT id::text, name, key_prefix, key_sha256, daily_cap_microcents,
                                       monthly_cap_microcents, rpm_limit, tpm_limit, loop_max_repeats,
                                       loop_window_seconds, semantic_cache_enabled, cache_ttl_seconds,
                                       fail_open_recommended, routing_policy, is_revoked, expires_at, rotated_at
                                FROM virtual_keys
                                WHERE tenant_id = :tid
                                """
                            ),
                            {"tid": tid},
                        )
                    ).fetchall()
                    for row in vkeys_rows:
                        rp = row[13] if isinstance(row[13], dict) else json.loads(row[13])
                        store.virtual_keys[row[0]] = {
                            "id": row[0],
                            "tenant_id": tid,
                            "name": row[1],
                            "key_prefix": row[2],
                            "key_sha256": str(row[3]).strip(),
                            "daily_cap_microcents": int(row[4]),
                            "monthly_cap_microcents": int(row[5]),
                            "rpm_limit": int(row[6]),
                            "tpm_limit": int(row[7]),
                            "loop_max_repeats": int(row[8]),
                            "loop_window_seconds": int(row[9]),
                            "semantic_cache_enabled": bool(row[10]),
                            "cache_ttl_seconds": int(row[11]),
                            "fail_open_recommended": bool(row[12]),
                            "routing_policy": rp,
                            "is_revoked": bool(row[14]),
                            "expires_at": row[15].isoformat() if row[15] else None,
                            "rotated_at": row[16].isoformat() if row[16] else None,
                        }

            rev_rows = (
                await session.execute(
                    text("SELECT jti::text, EXTRACT(EPOCH FROM expires_at) FROM revoked_jwts WHERE expires_at > NOW()")
                )
            ).fetchall()
            for jti_str, exp_ts in rev_rows:
                store.revoked_jtis[jti_str] = float(exp_ts)

            urev_rows = (
                await session.execute(text("SELECT user_id::text, EXTRACT(EPOCH FROM revoked_before) FROM user_revocations"))
            ).fetchall()
            for uid_str, ts in urev_rows:
                store.user_revoked_before[uid_str] = float(ts)
    except Exception:
        # Never block startup if tables are missing in unit/smoke tests without migrations.
        return


async def pg_upsert_user(pg_session_factory: Any, user_rec: dict[str, Any], claim_invites: bool = False) -> list[tuple[str, str]]:
    """Persist user profile without implicitly claiming invites unless explicitly requested."""
    if pg_session_factory is None:
        return []
    claimed: list[tuple[str, str]] = []
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(
                text(
                    """
                    INSERT INTO users (id, oidc_issuer, oidc_subject, email, full_name, password_hash)
                    VALUES (:id, 'brim-local-auth', :sub, :email, :full_name, :pw_hash)
                    ON CONFLICT (id) DO UPDATE SET
                        email = EXCLUDED.email,
                        oidc_subject = EXCLUDED.oidc_subject,
                        full_name = EXCLUDED.full_name,
                        password_hash = EXCLUDED.password_hash
                    """
                ),
                {
                    "id": user_rec["id"],
                    "sub": user_rec["email"],
                    "email": user_rec["email"],
                    "full_name": user_rec["full_name"],
                    "pw_hash": user_rec["password_hash"],
                },
            )
            if claim_invites:
                await session.execute(
                    text("SELECT claim_pending_invites(:email, :uid)"),
                    {"email": user_rec["email"], "uid": user_rec["id"]},
                )
            rows = (
                await session.execute(
                    text("SELECT tenant_id::text, role FROM get_user_companies(:uid)"),
                    {"uid": user_rec["id"]},
                )
            ).fetchall()
            claimed = [(r[0], r[1]) for r in rows]
    return claimed


async def pg_upsert_tenant_and_owner(
    pg_session_factory: Any, tenant: dict[str, Any], owner_id: str, owner_email: str = ""
) -> None:
    if pg_session_factory is None:
        return
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(
                text(
                    """
                    INSERT INTO users (id, oidc_issuer, oidc_subject, email, full_name)
                    VALUES (:uid, 'brim-principal', :uid_txt, :email, '')
                    ON CONFLICT (id) DO NOTHING
                    """
                ),
                {"uid": owner_id, "uid_txt": str(owner_id), "email": owner_email or f"{owner_id}@local"},
            )
            await session.execute(
                text(
                    """
                    INSERT INTO tenants (id, slug, name, custody_mode, payload_retention_enabled)
                    VALUES (:id, :slug, :name, :custody_mode, :payload_ret)
                    ON CONFLICT (id) DO UPDATE SET
                        slug = EXCLUDED.slug,
                        name = EXCLUDED.name,
                        custody_mode = EXCLUDED.custody_mode,
                        payload_retention_enabled = EXCLUDED.payload_retention_enabled
                    """
                ),
                {
                    "id": tenant["id"],
                    "slug": tenant["slug"],
                    "name": tenant["name"],
                    "custody_mode": tenant["custody_mode"],
                    "payload_ret": bool(tenant.get("payload_retention_enabled", False)),
                },
            )
            await session.execute(text("SELECT set_config('app.current_tenant', :tid, true)"), {"tid": tenant["id"]})
            await session.execute(
                text(
                    """
                    INSERT INTO tenant_memberships (tenant_id, user_id, role)
                    VALUES (:tid, :uid, 'OWNER')
                    ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = 'OWNER'
                    """
                ),
                {"tid": tenant["id"], "uid": owner_id},
            )


async def pg_delete_tenant(pg_session_factory: Any, tenant_id: str) -> None:
    if pg_session_factory is None:
        return
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(text("SELECT set_config('app.current_tenant', :tid, true)"), {"tid": tenant_id})
            await session.execute(text("DELETE FROM tenants WHERE id = :tid"), {"tid": tenant_id})


async def pg_upsert_membership(pg_session_factory: Any, tenant_id: str, user_id: str, role: str) -> None:
    if pg_session_factory is None:
        return
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(text("SELECT set_config('app.current_tenant', :tid, true)"), {"tid": tenant_id})
            await session.execute(
                text(
                    """
                    INSERT INTO tenant_memberships (tenant_id, user_id, role)
                    VALUES (:tid, :uid, :role)
                    ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role
                    """
                ),
                {"tid": tenant_id, "uid": user_id, "role": role},
            )


async def pg_delete_membership(pg_session_factory: Any, tenant_id: str, user_id: str) -> None:
    if pg_session_factory is None:
        return
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(text("SELECT set_config('app.current_tenant', :tid, true)"), {"tid": tenant_id})
            await session.execute(
                text("DELETE FROM tenant_memberships WHERE tenant_id = :tid AND user_id = :uid"),
                {"tid": tenant_id, "uid": user_id},
            )


async def pg_upsert_pending_invite(pg_session_factory: Any, tenant_id: str, email: str, role: str, invited_by: str) -> None:
    if pg_session_factory is None:
        return
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(text("SELECT set_config('app.current_tenant', :tid, true)"), {"tid": tenant_id})
            await session.execute(
                text(
                    """
                    INSERT INTO pending_invites (tenant_id, email, role, invited_by)
                    VALUES (:tid, :email, :role, :inv_by)
                    ON CONFLICT (tenant_id, email) DO UPDATE SET role = EXCLUDED.role
                    """
                ),
                {"tid": tenant_id, "email": email, "role": role, "inv_by": invited_by},
            )


async def pg_delete_pending_invite(pg_session_factory: Any, tenant_id: str, email: str) -> None:
    if pg_session_factory is None:
        return
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(text("SELECT set_config('app.current_tenant', :tid, true)"), {"tid": tenant_id})
            await session.execute(
                text("DELETE FROM pending_invites WHERE tenant_id = :tid AND LOWER(email) = LOWER(:email)"),
                {"tid": tenant_id, "email": email},
            )


async def pg_upsert_vault_key(pg_session_factory: Any, rec: dict[str, Any], created_by: str) -> None:
    if pg_session_factory is None:
        return
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(text("SELECT set_config('app.current_tenant', :tid, true)"), {"tid": rec["tenant_id"]})
            await session.execute(
                text(
                    """
                    INSERT INTO vault_keys (
                        id, tenant_id, provider, label, masked_preview, kms_key_id,
                        wrapped_dek, ciphertext, nonce, key_version, custom_base_url, is_active, created_by
                    ) VALUES (
                        :id, :tenant_id, :provider, :label, :masked_preview, :kms_key_id,
                        :wrapped_dek, :ciphertext, :nonce, :key_version, :custom_base_url, :is_active, :created_by
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        label = EXCLUDED.label,
                        masked_preview = EXCLUDED.masked_preview,
                        wrapped_dek = EXCLUDED.wrapped_dek,
                        ciphertext = EXCLUDED.ciphertext,
                        nonce = EXCLUDED.nonce,
                        key_version = EXCLUDED.key_version,
                        custom_base_url = EXCLUDED.custom_base_url,
                        is_active = EXCLUDED.is_active
                    """
                ),
                {**rec, "created_by": created_by},
            )


async def pg_upsert_virtual_key(pg_session_factory: Any, rec: dict[str, Any]) -> None:
    if pg_session_factory is None:
        return
    exp_dt = datetime.fromisoformat(rec["expires_at"]) if rec.get("expires_at") else None
    rot_dt = datetime.fromisoformat(rec["rotated_at"]) if rec.get("rotated_at") else None
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(text("SELECT set_config('app.current_tenant', :tid, true)"), {"tid": rec["tenant_id"]})
            await session.execute(
                text(
                    """
                    INSERT INTO virtual_keys (
                        id, tenant_id, name, key_prefix, key_sha256, daily_cap_microcents,
                        monthly_cap_microcents, rpm_limit, tpm_limit, loop_max_repeats,
                        loop_window_seconds, semantic_cache_enabled, cache_ttl_seconds,
                        fail_open_recommended, routing_policy, is_revoked, expires_at, rotated_at
                    ) VALUES (
                        :id, :tenant_id, :name, :key_prefix, :key_sha256, :daily_cap_microcents,
                        :monthly_cap_microcents, :rpm_limit, :tpm_limit, :loop_max_repeats,
                        :loop_window_seconds, :semantic_cache_enabled, :cache_ttl_seconds,
                        :fail_open_recommended, CAST(:routing_policy AS jsonb), :is_revoked, :expires_at, :rotated_at
                    )
                    ON CONFLICT (id) DO UPDATE SET
                        name = EXCLUDED.name,
                        key_prefix = EXCLUDED.key_prefix,
                        key_sha256 = EXCLUDED.key_sha256,
                        daily_cap_microcents = EXCLUDED.daily_cap_microcents,
                        monthly_cap_microcents = EXCLUDED.monthly_cap_microcents,
                        rpm_limit = EXCLUDED.rpm_limit,
                        tpm_limit = EXCLUDED.tpm_limit,
                        loop_max_repeats = EXCLUDED.loop_max_repeats,
                        loop_window_seconds = EXCLUDED.loop_window_seconds,
                        semantic_cache_enabled = EXCLUDED.semantic_cache_enabled,
                        cache_ttl_seconds = EXCLUDED.cache_ttl_seconds,
                        fail_open_recommended = EXCLUDED.fail_open_recommended,
                        routing_policy = EXCLUDED.routing_policy,
                        is_revoked = EXCLUDED.is_revoked,
                        expires_at = EXCLUDED.expires_at,
                        rotated_at = EXCLUDED.rotated_at
                    """
                ),
                {
                    **rec,
                    "routing_policy": json.dumps(rec["routing_policy"]),
                    "expires_at": exp_dt,
                    "rotated_at": rot_dt,
                },
            )


async def pg_delete_virtual_key(pg_session_factory: Any, tenant_id: str, vk_id: str) -> None:
    if pg_session_factory is None:
        return
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(text("SELECT set_config('app.current_tenant', :tid, true)"), {"tid": tenant_id})
            await session.execute(
                text("DELETE FROM virtual_keys WHERE tenant_id = :tid AND id = :vk_id"),
                {"tid": tenant_id, "vk_id": vk_id},
            )


async def pg_revoke_jti(pg_session_factory: Any, jti: str, user_id: str, expires_ts: float) -> None:
    if pg_session_factory is None:
        return
    try:
        uuid.UUID(jti)
    except ValueError:
        return
    exp_dt = datetime.fromtimestamp(expires_ts, tz=timezone.utc)
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(
                text(
                    """
                    INSERT INTO revoked_jwts (jti, user_id, expires_at)
                    VALUES (:jti, :uid, :exp)
                    ON CONFLICT (jti) DO NOTHING
                    """
                ),
                {"jti": jti, "uid": user_id, "exp": exp_dt},
            )


async def pg_revoke_all_user_sessions(pg_session_factory: Any, user_id: str, ts: float) -> None:
    if pg_session_factory is None:
        return
    dt = datetime.fromtimestamp(ts, tz=timezone.utc)
    async with pg_session_factory() as session:
        async with session.begin():
            await session.execute(
                text(
                    """
                    INSERT INTO user_revocations (user_id, revoked_before)
                    VALUES (:uid, :ts)
                    ON CONFLICT (user_id) DO UPDATE SET revoked_before = EXCLUDED.revoked_before
                    """
                ),
                {"uid": user_id, "ts": dt},
            )
