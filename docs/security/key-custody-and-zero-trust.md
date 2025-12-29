# Brim — Zero-Trust API Key Custody, STRIDE & OWASP LLM Controls

> **Design Objective:** Eliminate the #1 investor and CISO objection to AI Gateways (*"Why should we trust a startup with our master OpenAI/Anthropic API keys and private prompts?"*).

---

## 1. The 3-Mode API Key Custody Architecture

Brim never forces every customer into a single trust level. Tenants select their custody mode per workspace:

### Mode A: `ZERO_CUSTODY` (Stateless Pass-Through — Zero Key Storage)
- **How it works:** Customer sends their upstream key via `X-Upstream-Authorization` (or composite `Authorization: Bearer brm_zc_<policy_id>:<upstream_sk>` for strict 2-line OpenAI SDK compatibility) alongside their Brim policy key.
- **Guarantee:** Brim holds the upstream key strictly in `proxy-gateway` volatile RAM for the duration of the TLS request (`~500 ms`), zeroes the reference on completion, and **never writes it to Postgres, Redis, disk, logs, or OTel spans**. (`api-gateway` explicitly permits `X-Upstream-Authorization` while stripping `X-Internal-*` and `X-Tenant-*`.)
- **Investor Proof:** Even a total database dump of Brim yields **zero** upstream provider keys.

### Mode B: `ENVELOPE_VAULT` (KMS-Wrapped Virtual Keys — Default for Teams)
- **How it works:** Enables Brim **Virtual Keys** (`brm_vk_...`) so app developers never handle real `sk-...` keys.
- **Cryptographic Isolation:**
  1. Each stored upstream key generates a unique 256-bit **Data Encryption Key (DEK)**.
  2. The upstream key is encrypted with **AES-256-GCM** using canonical `aad = f"{tenant_id}:{key_id}:{key_version}"` (preventing ciphertext swapping across tenants!).
  3. The DEK itself is **asymmetrically wrapped** using `kms_key_id`: locally via **RSA-OAEP-SHA256** (`BRIM_KEK_PUBLIC_PEM` in `control-plane` can *only* wrap; `BRIM_KEK_PRIVATE_PEM` lives *only* in `proxy-gateway` to unwrap!), and in Azure cloud via **Azure Key Vault** RBAC (`Key Vault Crypto User` wrap-only on `control-plane`, unwrap on `proxy-gateway`).
  4. **Strict Process Boundary:** `control-plane` returns masked previews (`sk-proj-...8a9F`) and **cannot decrypt stored keys even locally**. `proxy-gateway` keeps unwrapped keys in a 15s TTL RAM LRU cache and checks key revocation inside the atomic Redis `reserve_budget_lua` script (zero Pub/Sub connection required).

### Mode C: `BYOC_SELF_HOSTED` (Customer-VPC Data Plane)
- **How it works:** Enterprise runs the open-source `brim-proxy` container inside their own AWS/Azure VPC. Keys and prompt payloads **never leave the customer's network**. Only anonymized usage events (`virtual_key_id`, `tokens_in`, `tokens_out`, `cost_usd`, `cache_hit`) stream asynchronously to Brim Control Plane.

---

## 2. Privacy-Preserving Logging & Cache-Safe PII Scrubbing

- **Metadata-Only Mode (Default):** Brim stores token counts, latency, model, cost, and semantic embedding vectors/hashes—**not plaintext prompts/responses** unless the tenant explicitly toggles `payload_retention_enabled` for debugging or RAG indexing.
- **Cache-Safe Deterministic Pseudonymization + In-Request Re-Hydration:**
  - *The Trap:* Replacing `"john@acme.com"` with a random UUID (`[EMAIL_9f2a]`) on every request destroys semantic and provider prompt caching!
  - *Brim's Fix:* Uses `HMAC-SHA256(HMAC(BRIM_PII_PEPPER, f"{tenant_id}:{day_utc}"), match)` (kept in `proxy-gateway` env/secret store, independent of KMS KEK) to generate deterministic placeholders (`[EMAIL_a4c1]`), and holds an **in-request reverse map in RAM** to restore real values in the response returned to the caller if configured (`pii_rehydrate_response=true`). Note: UTC day-boundary rotation intentionally expires 24h PII cache continuity cleanly.

---

## 3. STRIDE Threat Matrix

| ID | Threat | Mitigation | Verification |
| :--- | :--- | :--- | :--- |
| **T-01** | **Master Key Exfiltration** (SQLi / DB Backup Leak) | `ENVELOPE_VAULT` stores only KEK-wrapped DEK + AES-GCM ciphertext (`aad`-bound); `ZERO_CUSTODY` stores nothing; `control-plane` lacks KEK unwrap role. | Security test dumps DB row -> verifies zero plaintext substring; attempts cross-tenant AAD unwrap -> fails `InvalidTag`. |
| **T-02** | **Denial of Wallet** (Runaway Agent Loop / Stolen Virtual Key) | Redis sliding-window **Loop Detector** (rolling semantic/structural hash per `session_id`) + atomic Lua budget reservation (`DECRBY` microcents) before upstream call. | Loop chaos test fires 20 rapid identical calls -> calls 1–6 pass, call 7+ returns `429 LOOP_DETECTED` in `<5 ms`. |
| **T-03** | **Cross-Tenant Cache Poisoning / Leakage** | Every Redis/pgvector cache entry is scoped by `(tenant_id, virtual_key_id, model, system_prompt_sha256, temperature, top_p, tools_sha256, response_format_sha256, thread_sha256)` + Postgres `FORCE RLS`. | Integration test seeds Tenant A cache -> Tenant B sends identical prompt -> asserts 0% cache hit. |
| **T-04** | **Header Spoofing / Internal Bypass** | `api-gateway` (and Cloudflare Transform Rules in cloud) strips `X-Internal-*` and `X-Tenant-*` while preserving `X-Upstream-Authorization` for `ZERO_CUSTODY`; `/internal/v1/*` is ACA internal-only + HMAC-SHA256 (`<=60s` skew + nonce). | Forged internal header test -> `401/403`. |
| **T-05** | **SSRF via Custom Upstream URL** | Tenant custom model endpoints validate against strict HTTPS allowlist, resolve DNS once, and block RFC 1918 (`10.0.0.0/8`, `169.254.169.254` IMDS) / loopback IPs. | Unit test submits `http://169.254.169.254/latest/meta-data` -> rejected `422 SSRF_FORBIDDEN`. |

---

## 4. OWASP LLM Top 10 (2025) Mapping
- **LLM01 (Prompt Injection):** Optional input guardrail flags/blocks known jailbreak patterns and enforces strict XML data isolation in Brim's internal RAG Root-Cause Explainer.
- **LLM02 (Sensitive Info Disclosure):** Outbound PII/API-key scrubber (`AWS_ACCESS_KEY`, `sk-...`, credit cards, emails) runs before prompts leave to upstream providers.
- **LLM09 (Misinformation in RAG Explainer):** Brim's internal cost-spike RAG assistant attaches exact `event_id` / `pr_id` / `doc_chunk_id` citations and refuses (`INSUFFICIENT_TELEMETRY`) if billing logs don't back a claim.
- **LLM10 (Unbounded Consumption):** Brim's core raison d'être—atomic microcent budget reservation, loop circuit breaking, and CI/CD PR cost gates.
