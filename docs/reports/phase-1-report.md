# Phase 1 Completion Report — Foundation, Partitioned RLS DB & 3-Mode Key Vault

- **Date / Commit Window:** `2025-12-28` .. `2026-01-24` (with natural off-days on `Dec 29`, `Jan 1`, `Jan 4`, `Jan 7`)
- **Phase Plan:** [phase-1-foundation-and-key-vault.md](../superpowers/plans/phase-1-foundation-and-key-vault.md)
- **Branch Merged:** `feat/phase-1-foundation` -> `main` (`git merge --no-ff`)
- **Reviewer / Tester Subagents:** `Phase 1 Independent Tester` (`flash`), `Phase 1 Independent Security Reviewer` (`inherit`)

## 1. Planned vs. Completed
| Task | Planned Deliverable | Actual Status | Notes / Variance |
| :--- | :--- | :--- | :--- |
| Task 1.1 | Shared RFC 9457 errors, HMAC auth, OTel/Prometheus, RLS session + audit helper | **Done** | Added `httpx`/FastAPI TestClient middleware tests + fixed route-template Prometheus labels |
| Task 1.2 | Async Alembic migrations, 16-partition `pgvector`, `FORCE RLS`, `SECURITY DEFINER` lookups | **Done** | Added `docker-compose.dev.yml` (`pgvector:pg16`, `valkey:8`, `mongo:8`) and live DB integration test |
| Task 1.3 | Control-Plane JWT/RBAC, SSRF guard, RSA-OAEP Envelope Vault, Virtual Keys, BYOC policy | **Done** | Added `Idempotency-Key` helper, `ZERO_CUSTODY` vault guard, permanent revocation, Postman collection |

## 2. What Went Well
- Independent `flash` tester + `inherit` security reviewer loop caught **14 real defects before Phase 2** (notably PostgreSQL child-partition RLS bypass, `asyncpg` multi-statement migration error, SSRF CGNAT/DNS fail-open, and `APP_ENV=local` fail-open default).
- `uv` cleanly installed CPython 3.12 + 38 packages in `d:\dev\brim\.venv`, bypassing MSYS2 Python 3.11 C-extension friction.
- Live `alembic upgrade head` + `FORCE RLS` integration test ran and passed against `pgvector:pg16` in under 2 seconds.

## 3. What Went Wrong
- **Initial `alembic.ini` & `asyncpg` DDL Failure:** Running `alembic` from `d:\dev` failed until `script_location = %(here)s/migrations` was set; `asyncpg` rejected multi-statement `op.execute(...)` blocks, requiring one SQL statement per call.
- **Accidental `.egg-info/` Tracked in Early Commit:** `services/shared/brim_shared.egg-info/` was committed briefly before being added to `.gitignore` and untracked cleanly.
- **Docker Startup Delay:** Local PostgreSQL 18 lacked `pgvector`, and Docker Desktop was stopped, delaying live DB integration verification until Docker started.

## 4. Missed Items & Late Discoveries (Fixed in Review Loop)
- **Child Partition RLS Bypass:** Fixed in `002_partitions_rls.py` by applying `FORCE RLS` to all 32 `p00..p15` child partitions and revoking direct partition grants from `brim_app`.
- **Vault Custody & Revocation Bugs:** Fixed `store_vault_key` to block `ZERO_CUSTODY`/`BYOC_SELF_HOSTED` tenants (`403`), enforced `Idempotency-Key` conflicts (`409`), and removed the 24h TTL on `brm:revoked:{vk_hash}` so revocations are permanent.
- **SSRF Edge Cases:** Upgraded `validate_custom_base_url` to async `getaddrinfo`, `not ip.is_global`, IPv4-mapped checks, backslash/userinfo rejection, and fail-closed DNS handling.
- **Control-Plane DB Persistence (`shortcut`):** `InMemoryStore` currently backs FastAPI route unit tests; wiring `PostgresPoolStore` for `control-plane` HTTP handlers will be completed alongside `proxy-gateway` DB resolution in Phase 2 (`shortcut: InMemoryStore used for Phase 1 unit routes, replace with PostgresPoolStore in Phase 2`).

## 5. Test & Verification Results
| Suite | Command | Result | Scope / Caveats |
| :--- | :--- | :--- | :--- |
| Migrations | `d:\dev\brim\.venv\Scripts\alembic.exe -c d:\dev\brim\alembic.ini upgrade head` | **PASS** (`001_core -> 002_partitions_rls`) | Executed against live `pgvector:pg16` container |
| Unit + Integration | `d:\dev\brim\.venv\Scripts\pytest.exe d:\dev\brim\tests -v` | **9 passed, 0 failed, 0 skipped** | Route handlers tested with `InMemoryStore` + `FakeRedis`; DB RLS tested against live `pgvector:pg16` |

## 6. Improvements & Obstacles
- **Obstacle:** Windows Sandbox blocks host localhost TCP (`127.0.0.1:5433`) and Docker named pipes unless commands needing them run unsandboxed (`BypassSandbox: true`). Keeping pure unit tests sandboxed and DB/Docker steps isolated keeps safety tight.
- **Improvement for Phase 2:** Wire `PostgresPoolStore` directly for `control-plane` + `proxy-gateway` integration tests from the start so `resolve_virtual_key_by_hash` and `vault_keys` are exercised end-to-end against Postgres + Valkey.

## 7. What's Ahead (Phase 2 Readiness)
- **Entry Criteria Met:** Yes — `main` has verified partitioned `pgvector` schema, `FORCE RLS`, `brim_app` role, Envelope Vault crypto, and passing tests.
- **Next Phase:** [phase-2-hot-proxy-budget-and-loop.md](../superpowers/plans/phase-2-hot-proxy-budget-and-loop.md) (`mock-llm`, `proxy-gateway` `/v1/chat/completions` + `/v1/embeddings` + SSE tee, Redis Lua dual-cap budget + cold-start hydration, sliding-window loop detector, cache-safe PII scrubber, and Fail-Open SDK).
