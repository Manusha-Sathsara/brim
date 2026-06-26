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


---

## 4. Docker Compose Container Topology & Connections

When running `docker compose up -d`, `13` long-running containers + `1` one-shot init job (`init-infra`) connect across Docker's internal bridge network (`brim_default`) using service DNS names:

```text
Browser / OpenAI SDK (:8000, HTTP) ──▶ [traefik] ──┬── /v1/*      ──▶ [proxy-gateway-1, proxy-gateway-2] (:8000)
                                                   ├── /api/v1/*  ──▶ [control-plane] (:8001)
                                                   └── /*         ──▶ [web (Next.js BFF + UI)] (:3000)

proxy-gateway-1/2 ──(gRPC HTTP/2 h2c)──▶ [traefik :9091] ──▶ [worker-cron-1, worker-cron-2] (:9090)

[init-infra] ──▶ runs `alembic upgrade head` on postgres + writes RSA KEK pair to named volumes:
                   brim_kek_pub (/keys/pub)  ──(ro)──▶ [control-plane] + [proxy-gateway-1/2]
                   brim_kek_priv (/keys/priv)──(ro)──▶ [proxy-gateway-1/2] ONLY

Data Stores: [postgres :5432 / host :5433] · [valkey :6379 / host :6379] · [mongo :27017 / host :27018] · [mock-llm :8090]
Telemetry:   [tempo :4318 OTLP HTTP / host :13200] · [prometheus :9090 / host :9090] · [grafana :3000 / host :13001]
```

| Container | Connections & Purpose |
| :--- | :--- |
| `traefik` | Single public L7 entrypoint (`:8000` -> `:80`), Traefik dashboard (`:8080`), and internal gRPC `h2c` balancer (`:9091`). Strips forged `X-Internal-*`/`X-Tenant-*` headers and sets security response headers (`X-Frame-Options`, `nosniff`, etc.). |
| `web` | Next.js 15 App Router UI + BFF route handler (`/api/brim/[...path]`). Proxies browser requests to `control-plane:8001`, holds `brim_session` in `HttpOnly` cookies, strips `access_token` from browser JSON, and verifies same-origin headers on mutations. |
| `control-plane` | Auth (RS256 JWT + scrypt), workspace & consent-based invites, Vault KEK wrapping (public key only!), Virtual Key CRUD, RAG Cost Explainer, and CI Simulator (`postgres`, `valkey`, `mongo`, `tempo`). |
| `proxy-gateway-1` / `-2` | Hot OpenAI-compatible proxy (`/v1/*`). Holds both public+private KEK to unwrap DEKs in RAM, runs Lua budget/loop guards against `valkey`, reads/writes semantic cache in `postgres`, streams telemetry via `traefik:9091` to `worker-cron`, and forwards LLM traffic to `mock-llm` or upstream providers. |
| `worker-cron-1` / `-2` | Two gRPC ingest + distributed cron replicas (`worker-cron-headless` DNS / Traefik `:9091` balancing). Persists batched `UsageEvent`s into `postgres` & `mongo`, flushes outbox webhooks, computes hourly billing rollups, and runs RAG indexing using Postgres `cron_leases` fencing tokens. |
| `init-infra` | One-shot init container that waits for `postgres` health, runs `alembic upgrade head`, generates the RSA-2048 KEK keypair into `brim_kek_pub` / `brim_kek_priv`, and exits (`0`). |
| `postgres`, `valkey`, `mongo`, `mock-llm` | State & mock LLM layer (`pgvector/pgvector:pg16` with `FORCE RLS`, `valkey:8-alpine` Lua engine, `mongo:8` raw telemetry logs, `mock-llm:8090` zero-cost OpenAI stub). |
| `tempo`, `prometheus`, `grafana` | OpenTelemetry OTLP trace sink (`:4318`), Prometheus scraper (`5s` interval), and pre-provisioned Grafana dashboard (`:13001`). |

---

## 5. Local Kubernetes (`infra/k8s/`) Architecture & Commands

Brim ships Kubernetes manifests in `infra/k8s/` (deployed via `kustomize` to a local `kind` cluster or Docker Desktop Kubernetes):

- **Namespace Isolation:** All resources deploy into `Namespace: brim`.
- **Zero-Trust KEK Split via Secrets:** Job `init-infra` (`ServiceAccount: brim-init-sa`, namespace-scoped `Role` on `secrets`) runs `alembic upgrade head` and writes two separate Secrets: `brim-kek-public` and `brim-kek-private`. `control-plane` mounts ONLY `brim-kek-public`; `proxy-gateway` mounts both.
- **Workloads & Scaling:**
  - `StatefulSet: worker-cron` (`2` replicas: `worker-cron-0`, `worker-cron-1`) behind headless Service `worker-cron-headless` so Traefik balances HTTP/2 `h2c` gRPC frames evenly without ClusterIP TCP pinning.
  - `Deployment: proxy-gateway` (`2` replicas + `HorizontalPodAutoscaler` `minReplicas: 2`, `maxReplicas: 5` at 70% CPU).
  - `Deployment: control-plane`, `Deployment: web`, `Deployment: traefik` (`NodePort: 30080 -> localhost:8000`, `30081 -> localhost:8080`).
  - `NetworkPolicy: protect-data-stores` restricts `postgres`, `valkey`, and `mongo` ingress strictly to `tier: workload` pods.

```powershell
# Deploy / inspect Brim on local Kubernetes (kind)
kubectl apply -k infra/k8s/
kubectl get pods,svc,jobs,hpa -n brim
# Edge URL: http://localhost:8000/  |  Traefik UI: http://localhost:8080/  |  Prometheus: http://localhost:9090/
```
