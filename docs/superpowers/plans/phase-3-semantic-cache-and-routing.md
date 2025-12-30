# Phase 3 Handoff: Two-Tier Semantic Cache, Complexity Router & Circuit-Broken Fallback

- **Read Only:** `GEMINI.md`, `docs/adr/ADR-002-semantic-cache-and-loop-detection.md`, `docs/superpowers/specs/2025-12-27-brim-system-design.md` (Section 3.2)
- **Commit Window:** Feb 19 – Mar 14, 2026 (3–6 atomic commits/day)
- **User Flow Validated:** Flow 3 (15 ms cache hits for `$0.00`, zero cross-tenant/system-prompt cache bleed, automatic provider failover on upstream `429`).

## Tasks
### Task 3.1: Tier-1 Redis Exact Cache & Tier-2 ONNX (`bge-small`) Partitioned `pgvector` Semantic Cache
- **Files:** `services/proxy-gateway/app/cache/{exact_cache.py,semantic_cache.py,embedder.py}`, `tests/integration/test_semantic_cache_isolation.py`
- **Interfaces:** `lookup_cache(tenant_id, vk_id, model, sys_sha, temp, top_p, tools_sha, resp_fmt_sha, is_single_turn, prompt) -> CacheResult | None`, `store_cache_async(...)`, `stream_cached_sse(response_payload)`
- **Steps:** TDD tests verifying paraphrased prompt hits at `>= 0.92` (`X-Brim-Cache-Status: HIT_SEMANTIC`, cost `0`), synthetic SSE streaming on `stream=true` cache hit, differing `system_prompt` / `tools` misses, and Tenant B gets 0% hit on Tenant A's cached answers -> implement -> commit.

### Task 3.2: Complexity Router & Per-Provider Circuit Breaker (`CLOSED -> OPEN -> HALF_OPEN`)
- **Files:** `services/proxy-gateway/app/routing/{router.py,circuit_breaker.py}`, `tests/integration/test_failover_routing.py`
- **Steps:** TDD tests setting `mock-llm` to return 3 consecutive `429`s -> breaker opens for 30s and transparently routes to fallback provider (`Ollama` / secondary `mock-llm`); complexity hint `economy` routes to low-cost tier -> implement -> commit.

## Phase 3 Subagent & Review Gate
1. **Independent Tester (`flash`):** Run semantic isolation + circuit-breaker failover tests.
2. **Independent Reviewer (`inherit`):** Verify adaptive exact-vs-HNSW query plan inside `pgvector` tenant hash partitions and zero cache leakage.
3. **Output:** Create `docs/reports/phase-3-report.md` before starting Phase 4.
