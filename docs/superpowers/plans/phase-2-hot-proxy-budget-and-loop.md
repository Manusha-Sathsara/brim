# Phase 2 Handoff: Hot Proxy (`proxy-gateway`), Redis Lua Budget, Loop Breaker & Fail-Open SDK

- **Read Only:** `GEMINI.md`, `docs/api/openapi-and-contracts.md` (Section 1), `docs/adr/ADR-002-semantic-cache-and-loop-detection.md`, `docs/adr/ADR-004-postgres-outbox-and-async-billing.md`
- **Commit Window:** Jan 25 – Feb 18, 2026 (3–6 atomic commits/day)
- **User Flows Validated:** Flow 1 (2-line `base_url` swap), Flow 3 (SSE streaming + Fail-Open), Flow 4 (Loop interception).

## Tasks
### Task 2.1: `mock-llm` Test Server & `proxy-gateway` `/v1/chat/completions` + `/v1/embeddings` (JSON + SSE Tee)
- **Files:** `services/mock-llm/app/main.py`, `services/proxy-gateway/app/{main.py,proxy/stream_tee.py,vault/ram_unwrap.py}`, `tests/integration/test_proxy_streaming.py`
- **Interfaces:** Supports `ENVELOPE_VAULT` RSA-OAEP RAM unwrap (15s LRU) and `ZERO_CUSTODY` (`X-Upstream-Authorization` or `brm_zc_<policy>:<sk>`). Injects `stream_options.include_usage=true` and counts `tiktoken` fallback tokens on disconnect.
- **Steps:** TDD tests for non-buffered SSE chunk forwarding + mid-stream client disconnect cleanup + `/v1/embeddings` proxy + `ZERO_CUSTODY` zero-DB-write assertion -> implement -> commit.

### Task 2.2: Redis Atomic Lua Microcent Budget & Sliding-Window Loop Detector
- **Files:** `services/proxy-gateway/app/guardrails/{budget_lua.py,loop_detector.py,pii_scrubber.py}`, `tests/integration/test_budget_and_loop.py`
- **Interfaces:** `reserve_budget_lua(redis, vk_id, vk_hash, max_est_microcents, daily_cap, monthly_cap) -> BudgetDecision` (checks revocation + dual day/month windows; hydrates from Postgres on cold Redis miss via `SETNX`), `reconcile_budget_lua(...)`, `check_loop_window(redis, vk_id, session_or_fallback_sig, prompt_sig) -> bool`, `scrub_pii_deterministic(text, tenant_day_salt) -> tuple[str, dict]` (with in-request RAM re-hydration)
- **Steps:** TDD concurrency test (20 parallel calls vs `\$0.05` cap + cold Redis hydration), loop test (with and without `X-Brim-Session-Id`, call #7 -> `429 LOOP_DETECTED`), deterministic PII placeholder + response re-hydration test -> implement -> commit.

### Task 2.3: Lightweight Python Fail-Open Client Wrapper (`sdk/python/brim_client.py`)
- **Files:** `sdk/python/brim_client.py`, `tests/unit/test_fail_open_sdk.py`
- **Steps:** TDD test simulating unreachable Brim (`800 ms` timeout) with `fail_open=True` -> verifies transparent fallback to direct upstream URL -> commit.

## Phase 2 Subagent & Review Gate
1. **Independent Tester (`flash`):** Run streaming, burst-race, loop, and fail-open suites.
2. **Independent Reviewer (`inherit`):** Verify `<15 ms` hot-path overhead (zero synchronous Postgres writes in `/v1/chat/completions`).
3. **Output:** Create `docs/reports/phase-2-report.md` before starting Phase 3.
