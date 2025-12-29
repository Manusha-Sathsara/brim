# Phase 1 Handoff: Foundation, Partitioned RLS DB & 3-Mode Key Vault

- **Read Only:** `GEMINI.md`, `docs/data/database-schema-and-migrations.md`, `docs/security/key-custody-and-zero-trust.md`
- **Commit Window:** Dec 28, 2025 – Jan 24, 2026 (3–6 atomic commits/day, realistic off-days, `feat/phase-1-*` merged via `--no-ff`)
- **User Flow Validated:** Flow 1 (CTO chooses Custody Mode, stores key via Envelope Vault, creates Virtual Key; zero raw `sk-...` exposure).

## Tasks
### Task 1.1: Shared Package (`services/shared/`) — RFC 9457, HMAC Auth, OTel & RLS Helper
- **Files:** `services/shared/brim_shared/{errors.py,hmac_auth.py,db.py,telemetry.py}`, `tests/unit/test_shared.py`
- **Interfaces:** `tenant_scoped_session(engine, tenant_id: UUID)`, `sign_internal(secret, body, ts) -> str`, `append_audit_log(...)`
- **Steps:** TDD tests for RFC 9457 serialization, HMAC 60s skew rejection -> implement -> commit.

### Task 1.2: Alembic Migrations — 16-Partition `pgvector`, `FORCE RLS` & Audit Chain
- **Files:** `migrations/versions/{001_core.py,002_partitions_rls.py}`, `tests/integration/test_db_rls.py`
- **Steps:** TDD test proving fail-closed `NULL` tenant check returns 0 rows, `SECURITY DEFINER` functions (`resolve_virtual_key_by_hash`, `resolve_user_memberships`, `claim_outbox_batch`) resolve safely without `BYPASSRLS`, partition pruning (`p00..p15`), and `audit_logs` immutability triggers -> migrate & verify -> commit.

### Task 1.3: Control Plane Auth, RBAC, SSRF Validator & Envelope Vault Write
- **Files:** `services/control-plane/app/{main.py,auth/jwt_rbac.py,vault/envelope.py,routes/{tenants.py,vault.py,byoc.py}}`, `tests/integration/test_vault_and_rbac.py`
- **Interfaces:** `encrypt_upstream_key(kek_pub_pem, tenant_id, key_id, version, plaintext) -> WrappedKey` (RSA-OAEP + AES-256-GCM canonical `aad`), `POST /api/v1/tenants`, `POST/GET/DELETE /api/v1/vault/keys`, `POST/GET/PATCH /api/v1/virtual-keys`, `GET /api/v1/byoc/policy`, `POST /dev/token` (`APP_ENV=local` only)
- **Steps:** TDD tests for AAD cross-tenant tamper failure (`InvalidTag`), RSA-OAEP public-only `control-plane` zero-decrypt proof, SSRF `169.254.169.254` rejection (`422`), RBAC matrix, and Redis `brm:revoked:{vk_hash}` invalidation -> implement -> commit.

## Phase 1 Subagent & Review Gate
1. **Independent Tester (`flash`):** Run `pytest tests/unit tests/integration -v`; execute negative AAD-swap & SSRF probes.
2. **Independent Reviewer (`inherit`):** Verify `control-plane` holds zero KEK unwrap capability and zero `sk-...` logging.
3. **Output:** Create `docs/reports/phase-1-report.md` before starting Phase 2.
