# Brim Free Hybrid Cloud Deployment (`US East`)

Brim runs **local-first** on Docker Compose and deploys onto a **$0/month free hybrid stack** (or Azure for Students $100 credit) with **region pinning in `us-east-1` / `eastus`**.

## 1. Architecture Placement
| Component | Provider / Tier | Cost | Notes |
| :--- | :--- | :--- | :--- |
| **Web Portal (`apps/web`)** | Cloudflare Pages | `$0` | Deploy `apps/web`; set `BRIM_CONTROL_PLANE_URL` env var; Cloudflare Transform Rules strip external `X-Internal-*` and `X-Tenant-*` while preserving `X-Upstream-Authorization`. |
| **Postgres + pgvector** | Neon Free (`aws-us-east-1`) | `$0` | Run `BRIM_DATABASE_URL=<neon_admin_url> alembic upgrade head`. Create `brim_app` (`NOBYPASSRLS`) role for runtime. |
| **Valkey / Redis** | Upstash Redis Free (`us-east-1`) | `$0` | Used strictly for hot-path Lua budgets, loop sliding window, and exact cache (zero background polling!). |
| **Telemetry Store** | MongoDB Atlas M0 Free (`us-east-1`) | `$0` | Stores `usage_events` (TTL indexed) and `usage_rollups_hourly`. |
| **Gateway, Control Plane & gRPC Worker** | Azure Container Apps Consumption (`eastus`) | Free Grant / Student Credit | Deployed via `infra/cloud/azure/main.bicep`. `brim-worker` uses internal `transport: 'http2'` for gRPC streaming; `brim-cron-job` runs on a 15-minute `Schedule` so workers scale to `0` replicas when idle. |

## 2. Deploy Commands
```bash
az group create --name brim-prod --location eastus

az deployment group create \
  --resource-group brim-prod \
  --template-file infra/cloud/azure/main.bicep \
  --parameters \
    databaseUrl="$BRIM_DATABASE_URL" \
    redisUrl="$BRIM_REDIS_URL" \
    mongoUrl="$BRIM_MONGO_URL" \
    internalSecret="$BRIM_INTERNAL_SECRET" \
    kekPublicPem="$(cat kek_public.pem)" \
    kekPrivatePem="$(cat kek_private.pem)" \
    alertEmail="you@university.edu" \
    proxyMinReplicas=0
```

## 3. Guarding Azure Student Credits
- `studentBudget` configures automatic alerts at **$10 (`20%`), $25 (`50%`), and $50 (`100%` Forecasted)**.
- Keep `proxyMinReplicas=0` outside live demos (Pair with `brim_client.py` `connect_timeout_ms=10000` cold-start mode, or set `proxyMinReplicas=1` during live presentations for strict `<=800ms` Fail-Open SLA).
