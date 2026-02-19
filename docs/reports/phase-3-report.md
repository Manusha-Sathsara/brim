# Phase 3 Completion Report — Two-Tier Semantic Cache, Complexity Router & Failover

- **Date / Commit Window:** `2026-02-19` .. `2026-03-14` (natural off-days across weekends/mid-sprint gaps)
- **Phase Plan:** [phase-3-semantic-cache-and-routing.md](../superpowers/plans/phase-3-semantic-cache-and-routing.md)
- **Branch Merged:** `feat/phase-3-cache-and-routing` -> `main` (`git merge --no-ff`)
- **Reviewer / Tester Subagents:** `Phase 3 Independent Tester` (`flash`), `Phase 3 Independent Reviewer` (`inherit`)

## 1. Planned vs. Completed
| Task | Planned Deliverable | Actual Status | Notes / Variance |
| :--- | :--- | :--- | :--- |
| Task 3.1 | Tier-1 Redis exact + Tier-2 ONNX (`bge-small-en-v1.5`) partitioned `pgvector` semantic cache + SSE replay | **Done** | Added `tools`, `response_format`, `top_p`, `is_single_turn` scoping + `HIT_SEMANTIC` synthetic SSE |
| Task 3.2 | Complexity router (`economy`/`balanced`/`flagship`) + per-provider circuit breaker failover | **Done** | Unified failover loop across both non-streaming and `stream=True` requests |

## 2. What Went Well
- Real `fastembed` (`BAAI/bge-small-en-v1.5`, 384-dim) ONNX embeddings ran against live `pgvector:pg16` 16-way hash partitions with `FORCE RLS`, proving `HIT_EXACT`, `HIT_SEMANTIC`, cross-tenant `MISS`, and synthetic SSE replay in 4.2s total.
- Independent reviewer caught 6 critical routing/cache interaction bugs before Phase 4.

## 3. What Went Wrong
- **`UnboundLocalError` on First Cache Store:** `cache_manager.store` initially referenced `in_tok`/`out_tok` before usage extraction; fixed immediately.
- **Similarity Calibration Observation:** `"How do I reset my password?"` vs `"I forgot how to reset my account password"` scored `0.911` on `bge-small-en-v1.5` (below default `0.92`), whereas `"How can I reset my password?"` scored `0.9935`. Exposed `cache_similarity_threshold` per `PolicyRecord` so tenants can tune `0.88–0.95`.

## 4. Missed Items & Late Discoveries (Fixed in Review Loop)
1. **Revoked Key Cache Bypass:** Moved revocation + remaining budget check (`reserve(..., est=0)`) ahead of `cache_manager.lookup()` and added `X-Brim-Budget-Remaining-Microcents` on cache hits.
2. **Economy/Fallback Cache Poisoning:** Selected candidate routes before cache lookup and pinned `chosen_route.model` before `cache_manager.store()`.
3. **Streaming Failover Gap:** Unified `stream=True` into the same `select_candidate_routes()` + circuit-breaker failover loop as non-streaming calls.
4. **Cross-Tenant `vault_key_id` in `ZERO_CUSTODY` Routing & Unwrap Budget Leak:** Added `vk_rec["tenant_id"] != policy.tenant_id` check in `router.py` and budget release on `_unwrap_route_auth` failure.
5. **Null `temperature`/`top_p` Crash & Missing `is_single_turn` in Tier-1 Key:** Fixed both in `semantic_cache.py`.

## 5. Test & Verification Results
| Suite | Command | Result | Scope / Caveats |
| :--- | :--- | :--- | :--- |
| Full Suite (Phase 1–3) | `d:\dev\brim\.venv\Scripts\pytest.exe d:\dev\brim\tests -v` | **20 passed, 0 failed, 0 skipped** (4.20s) | Verified against live `pgvector:pg16` + `valkey:8` + cached ONNX `bge-small-en-v1.5` |

## 6. Improvements & Obstacles
- **Obstacle:** First `fastembed` run downloads ~45 MB ONNX weights from HuggingFace (requires network once; subsequent runs work completely offline).
- **Improvement for Phase 4:** Add MongoDB (`pymongo`) telemetry persistence (`usage_events`) and wire `worker-cron` + CI gate + RAG root-cause explainer.

## 7. What's Ahead (Phase 4 Readiness)
- **Entry Criteria Met:** Yes — semantic cache, ONNX embeddings, complexity routing, and streaming/non-streaming circuit-breaker failover are verified.
- **Next Phase:** [phase-4-rag-explainer-cron-and-ci.md](../superpowers/plans/phase-4-rag-explainer-cron-and-ci.md) (Async MongoDB/Postgres billing rollups, 4 lease-locked cron jobs, CI/CD PR cost gate, and citation-verified RAG cost explainer).
