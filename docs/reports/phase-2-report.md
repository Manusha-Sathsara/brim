# Phase 2 Completion Report — Hot Proxy, Redis Lua Budget, Loop Breaker & Fail-Open SDK

- **Date / Commit Window:** `2026-01-25` .. `2026-02-18` (natural off-days on `Jan 25`, `Jan 27–Feb 1`, `Feb 3–4`, `Feb 6–8`, `Feb 10–11`, `Feb 13–15`, `Feb 17`)
- **Phase Plan:** [phase-2-hot-proxy-budget-and-loop.md](../superpowers/plans/phase-2-hot-proxy-budget-and-loop.md)
- **Branch Merged:** `feat/phase-2-hot-proxy` -> `main` (`git merge --no-ff`)
- **Reviewer / Tester Subagents:** `Phase 2 Independent Tester` (`flash`), `Phase 2 Independent Reviewer` (`inherit`)

## 1. Planned vs. Completed
| Task | Planned Deliverable | Actual Status | Notes / Variance |
| :--- | :--- | :--- | :--- |
| Task 2.1 | `mock-llm` stub + `proxy-gateway` `/v1/chat/completions` & `/v1/embeddings` + SSE tee + `ZERO_CUSTODY` | **Done** | Added both `brm_zc_<pol>:<sk>` composite auth and `X-Brim-Policy-Key` + `X-Upstream-Authorization` |
| Task 2.2 | Redis Lua dual-cap budget + cold-start hydration, sliding-window Loop Detector, cache-safe PII scrubber | **Done** | Added recursive scrubbing on lists/tool calls + streaming SSE PII re-hydration |
| Task 2.3 | Lightweight Fail-Open Python SDK (`sdk/python/brim_client.py`) | **Done** | Handles `TransportError`/`TimeoutException`/`5xx` while strictly preserving `429`/`401` policy blocks |

## 2. What Went Well
- Live `Valkey 8` integration tests validated 20-way concurrent Redis Lua budget reservation (`5` allowed, `15` blocked with zero race overspend), cold-start hydration, loop detection, and atomic key revocation.
- `BrimClient` verified both gateway-outage fail-open and policy enforcement (`429 LOOP_DETECTED` never bypassed).

## 3. What Went Wrong
- **Monorepo `app` Namespace Collision Risk:** Caught early before writing `proxy-gateway` (`services/control-plane/app` vs `proxy-gateway`), resolved by naming new packages explicitly (`brim_proxy`, `brim_mock_llm`).
- **`tiktoken` Offline Sandbox Risk:** `tiktoken.get_encoding` downloads BPE files on first run; mitigated with safe fallback in `count_tokens_safe`.
- **Negative `max_tokens` Validation Gap:** First patch clamped `-100` to `0` instead of rejecting negative `max_tokens` with `422`. Fixed and pinned by test.

## 4. Missed Items & Late Discoveries (Fixed in Review Loop)
1. **Negative `max_tokens` Redis Credit Bypass:** Fixed `main.py`, `store.py`, and `_RESERVE_LUA` (`est < 0` rejected, `day_spend >= daily_cap` blocks `est=0`).
2. **Mid-Stream `CancelScope` Abortion:** Wrapped SSE `finally:` cleanup/reconciliation in `anyio.CancelScope(shield=True)` plus incremental UTF-8 decoder.
3. **UTC Midnight Window Drift & Missing TTLs:** Pinned `day_key`/`mon_key` on `BudgetDecision` and ensured `_RECONCILE_LUA` sets `EXPIRE` when `TTL == -1`.
4. **Revoked `ZERO_CUSTODY` Bypass & `/v1/embeddings` Metering:** Added `is_revoked` check on `X-Upstream-Authorization`, `X-Brim-Policy-Key` support, upstream error budget release (`actual=0`), `InvalidTag` `403` guard, and full `/v1/embeddings` PII + budget + usage logging.

## 5. Test & Verification Results
| Suite | Command | Result | Scope / Caveats |
| :--- | :--- | :--- | :--- |
| Full Suite (Phase 1 + 2) | `d:\dev\brim\.venv\Scripts\pytest.exe d:\dev\brim\tests -v` | **18 passed, 0 failed, 0 skipped** (3.29s) | Tested against live `pgvector:pg16` + `valkey:8` containers and `mock-llm` ASGI transport |

## 6. Improvements & Obstacles
- **Obstacle:** Read-only `research` subagents cannot connect to host localhost TCP ports (`5433`, `6379`) inside the sandbox, so container integration suites must be verified directly with `BypassSandbox: true` by the coordinator.
- **Improvement for Phase 3:** Wire `PostgresPoolStore` alongside `ProxyStore` so `resolve_virtual_key_by_hash` and partitioned `semantic_cache_entries` run end-to-end against Postgres in `tests/integration/test_semantic_cache_isolation.py`.

## 7. What's Ahead (Phase 3 Readiness)
- **Entry Criteria Met:** Yes — `proxy-gateway` enforces loop detection, PII scrubbing, atomic dual-cap budgets, and SSE streaming with 18/18 passing tests.
- **Next Phase:** [phase-3-semantic-cache-and-routing.md](../superpowers/plans/phase-3-semantic-cache-and-routing.md) (Tier-1 exact + Tier-2 ONNX `bge-small-en-v1.5` partitioned `pgvector` semantic cache, synthetic SSE cache replay, complexity router, and per-provider circuit breakers).
