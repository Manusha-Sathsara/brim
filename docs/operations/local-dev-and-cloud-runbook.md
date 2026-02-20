# Brim — Local-First Docker Compose, Chaos Testing & Free Cloud Runbook

---

## 1. Local Stack (`docker compose up`)
| Service | Image / Runtime | Port | RAM Budget | Role |
| :--- | :--- | :--- | :--- | :--- |
| `traefik` | `traefik:v3` | `80`, `8080`, `9091` (`h2c`) | `128 MB` | L7 LB across 2x `proxy-gateway` + `h2c` gRPC LB across `worker-cron` |
| `proxy-gateway` (x2) | Python 3.12 / FastAPI | internal `:8000` | `512 MB` x2 | Hot proxy, Lua budget, loop breaker, ONNX cache, SSE tee |
| `control-plane` | Python 3.12 / FastAPI | internal `:8001` | `384 MB` | Auth, Vault write, CI gate, RAG cost explainer |
| `worker-cron` (x2) | Python 3.12 | internal | `384 MB` x2 | `SKIP LOCKED` billing rollups, RAG indexer, 4 cron jobs |
| `web` | Next.js 15 | via Traefik `/` | `384 MB` | Dark-slate Brim dashboard + Quickstart + RAG chat |
| `mock-llm` | FastAPI stub | internal `:8090` | `96 MB` | Zero-cost OpenAI-compatible mock (latency/429/SSE faults) |
| `postgres` | `pgvector/pgvector:pg16` | `5432` | `768 MB` | RLS, partitioned vectors, outbox, audit chain |
| `valkey` | `valkey/valkey:8-alpine` | `6379` | `128 MB` | Atomic budget Lua, loop window, exact cache |
| `prometheus` + `grafana` + `tempo` | OSS images | `9090`, `3000`, `3200` | `512 MB` | Metrics, dashboards, distributed traces |
| `ollama` *(optional profile)* | `ollama/ollama` | `11434` | `2.5 GB` | Local open-weights LLM if offline |

---

## 2. Local Chaos & Verification Tests (Must Pass Before Cloud)
1. **Runaway Loop & Denial-of-Wallet Test:** Script fires 20 rapid identical calls via `OpenAI(base_url="http://localhost/v1")` -> calls 1–6 pass, call 7+ returns `429 LOOP_DETECTED` in `<5 ms`.
2. **Concurrent Budget Race Test:** Virtual key has `\$0.05` left; fire 20 parallel requests -> Redis Lua prevents overspend beyond exact reservation ceiling.
3. **Replica Kill / Zero-Drop Failover:** Fire `k6` load at `/v1/chat/completions` -> `docker kill` 1 of 2 `proxy-gateway` replicas -> Traefik evicts failed node with `0` failed user requests.
4. **Upstream Outage Failover:** Set `mock-llm` to return `429` -> circuit breaker opens after 3 failures and routes seamlessly to backup provider.
5. **Cron Lease Split-Brain Test:** 2 `worker-cron` replicas tick simultaneously -> `cron_leases` fencing token permits exactly 1 run.
6. **gRPC HTTP/2 Load-Balancing Test:** Stream 500 `UsageBatch` messages through Traefik `h2c` `:9091` -> verify RPCs distribute across both `worker-cron` replicas (no HTTP/2 connection pinning) and `IngestAck` returns exact deduplicated counts.

---

## 3. Free Hybrid Cloud Deployment (Region-Pinned `US East`)
- **Edge & UI:** Cloudflare Pages + Transform Rules (strip `X-Internal-*` and `X-Tenant-*`, preserve `X-Upstream-Authorization`) (`$0`).
- **Containers:** Azure Container Apps Consumption (`eastus`; `minReplicas: 0` with SDK `connect_timeout_ms=10000` cold-start mode or lightweight 5-min warmup ping, OR `minReplicas: 1` for `proxy-gateway` during active demos on \$100 student credit to keep `800 ms` Fail-Open SLA; Azure Budget Alerts at **\$10 / \$25 / \$50**).
- **Auth & KEK:** Clerk/Auth0 Free OIDC JWKS + ACA Secret Store (`BRIM_KEK_PRIVATE_PEM` isolated to `proxy-gateway`, `BRIM_KEK_PUBLIC_PEM` on `control-plane`) or Azure Key Vault RBAC.
- **Database:** Neon Free (`aws-us-east-1`, `pgvector` included, 0.5 GB).
- **Redis:** Upstash Free (`us-east-1`, hot-path budget/loop/cache only—zero worker polling!).
- **Scheduled Triggers:** Azure Container Apps Scheduled Job / GitHub Actions calling signed `/internal/v1/cron/tick` so `worker-cron` stays at `0` replicas when idle.
- **Observability:** Grafana Cloud Free Tier.
