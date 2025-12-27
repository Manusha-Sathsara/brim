# ADR-002: Two-Tier Semantic Cache, Deterministic PII & Sliding-Window Loop Breaker

- **Status:** Accepted
- **Context:** Naive exact-string caching misses paraphrased queries, while random-salt PII redaction breaks caching. Meanwhile, buggy agent loops cause "Denial of Wallet" spend spikes within seconds.
- **Decision:**
  1. Run cache-safe deterministic PII pseudonymization (`HMAC(daily_tenant_salt, match)`) *before* cache lookup and upstream forwarding.
  2. Use **Tier 1 Redis exact hash** + **Tier 2 in-container ONNX (`bge-small-en-v1.5`, 384-dim) `pgvector` semantic cache** (`>= 0.92` cosine, scoped strictly by `(tenant_id, virtual_key_id, model, system_prompt_sha256, temperature, top_p, tools_sha256, response_format_sha256, is_single_turn)`). On `stream=true` cache hits, synthetically stream the cached `response_payload` as standard SSE chunks.
  3. Enforce a **Redis sliding-window Loop Detector** keyed by `(virtual_key_id, session_id)` (or `(virtual_key_id, sha256(system_prompt + client_ip))` when `X-Brim-Session-Id` is omitted) running **before** cache lookup so runaway agent loops cannot spin silently on cached replies (`429 LOOP_DETECTED`).
- **Consequences:** Cuts repetitive workload spend 30–70% without cross-tenant or system-prompt cache contamination.
