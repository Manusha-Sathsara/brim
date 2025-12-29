# Brim — End-to-End User Flows & Feature Validation Matrix

> **Rule:** Every technical feature in Brim must trace back to a concrete user outcome. If a user cannot feel the benefit in <5 minutes, the feature is cut or redesigned.

---

## User Flow 1: Startup CTO / Security Lead Onboarding (Trust + 2-Line Setup)
**Goal:** Connect AI billing control in `< 5 minutes` without handing over unrevocable master keys blindly.

```text
[1. Sign Up / Create Workspace]
       │
       ▼
[2. Choose Key Custody Mode] ──► (A) Zero-Custody Pass-Through (Brim never stores sk-...)
                             ──► (B) Envelope Vault (KMS-wrapped AES-256-GCM; enables Virtual Keys)
                             ──► (C) Self-Hosted BYOC Proxy (Docker container in customer VPC)
       │
       ▼
[3. Create Virtual Key + Guardrails]
   - Name: "support-bot-prod" | Daily Cap: $50 | Loop Breaker: ON (6 similar calls / 20s)
   - Semantic Cache: ON (similarity >= 0.92, TTL 24h) | Fail-Open: ON
       │
       ▼
[4. Copy 2-Line SDK Snippet -> Send First Test Call -> See Live Trace in <2s]
```
**Validation Criteria:**
- Time from login to live request visible in dashboard `< 5 min`.
- Zero raw `sk-...` key ever returned in any `GET` API response or logged to stdout/OTel.

---

## User Flow 2: Application Developer (Local Dev + CI/CD Pre-Merge Cost Gate)
**Goal:** Catch prompt bloat and accidental loops *before* deploying to production (**Planning > Prevention > Detection**).

1. Developer runs `OpenAI(base_url="http://localhost/v1", api_key="brm_vk_dev_...")` locally.
2. Developer edits a prompt/agent chain and opens a GitHub Pull Request.
3. **CI GitHub Action** runs the app's AI integration tests against `POST /api/v1/ci/simulate` (or Brim staging proxy with `X-Brim-Run-Id: pr-42`).
4. Brim compares PR #42's avg tokens/run and loop score against `main`'s baseline and posts a PR check:
   - *Pass:* `+4% tokens/run, 0 loop patterns, est. monthly impact +$12.`
   - *Fail:* `+340% tokens/run & 1 unbounded retry loop detected -> Merge Blocked.`

**Validation Criteria:** Intentional prompt-bloat PR fixture fails CI check automatically with exact diff telemetry.

---

## User Flow 3: End-User Chatting With the Company's App (Invisible UX + Resilience)
**Goal:** End-user never suffers broken streaming, slow lag, or outages caused by Brim.

1. End-user asks *"How do I export my invoice PDF?"* inside the customer's support chat.
2. **Cache Hit Path:** Brim embeds prompt on CPU (`~8 ms`), finds cosine `>= 0.92` match in Redis/pgvector, and streams the cached answer back in `< 20 ms` (`$0.00` spent).
3. **Cache Miss + Upstream Outage Path:** Brim forwards stream (`SSE`) immediately without buffering (`< 12 ms` gateway overhead). If OpenAI returns `429`/`503`, Brim's Circuit Breaker transparently fails over to the configured backup model (`Gemini` / `Groq` / `Ollama`).
4. **Brim Down Path (Fail-Open SDK):** If Brim's proxy itself is unreachable beyond 800 ms connect timeout, the lightweight Brim client wrapper routes directly to upstream OpenAI so the end-user never sees an error.

---

## User Flow 4: On-Call Engineer / FinOps Lead During a 3 AM Spike (Loop Stop + RAG Root Cause)
**Goal:** Stop bleeding money immediately and find *why* it happened in 60 seconds instead of 4 hours.

1. A buggy deploy causes a customer's coding agent to retry a failing tool call in a tight loop.
2. At request #6 within 20s, Brim's **Loop Detector** blocks request #7 (`429 LOOP_DETECTED`), saving ~$180/hour, and fires a Slack/Webhook alert.
3. Engineer opens Brim Dashboard → clicks **Investigate Spike (RAG Assistant)** → asks: *"Why did `coding-agent` trigger loop alerts at 03:14 UTC?"*
4. Brim's RAG service retrieves the last 20 spike metadata summaries + indexed GitHub PR/deploy notes + architecture docs and answers with citations:
   > *"Loop originated on `session_id=s_981` (`tenant=acme`) hitting `gpt-4o` after deploy `sha:a81f2` (`PR #118: increased retry_max from 2 to 50`). Suggested fix: revert retry_max."*

---

## Feature-to-Flow Traceability Check
| Technical Feature | Validated By User Flow |
| :--- | :--- |
| 3-Mode Key Custody (`ZERO_CUSTODY` / `VAULT` / `BYOC`) | Flow 1 (CTO Trust) |
| `base_url` OpenAI-compatible SSE Proxy + Fail-Open | Flow 1, Flow 3 |
| CI/CD PR Dry-Run Cost & Loop Simulator | Flow 2 |
| Redis + `pgvector` Semantic Cache + Deterministic PII Redaction | Flow 3 |
| Circuit Breaker + Multi-Provider Load Balancing | Flow 3 |
| Loop Breaker + Async Billing + Cron Rollups + RAG Explainer | Flow 4 |
