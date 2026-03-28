# Phase 5 Completion Report — Brim Brand UI, Traefik HTTP + `h2c` gRPC LB, Chaos Suite & Hybrid Cloud IaC

- **Date / Commit Window:** `2026-04-09` .. `2026-04-28` (3 feature branches with natural off-days)
- **Phase Plan:** [phase-5-dashboard-chaos-and-cloud.md](../superpowers/plans/phase-5-dashboard-chaos-and-cloud.md)
- **Branches Merged:**
  1. `feat/phase-5-web-portal` -> `main` (`git merge --no-ff`, `2026-04-14`)
  2. `feat/phase-5-compose-traefik-grpc` -> `main` (`git merge --no-ff`, `2026-04-22`)
  3. `feat/phase-5-cloud-iac-ci` -> `main` (`git merge --no-ff`, `2026-04-28`)
- **Reviewer / Tester Subagents:** `Phase 5 Independent Tester` (`flash`), `Phase 5 Independent Reviewer` (`inherit`)

## 1. Planned vs. Completed
| Task | Planned Deliverable | Actual Status | Notes / Variance |
| :--- | :--- | :--- | :--- |
| Task 5.1 | `apps/web/` Next.js 15 dark-slate Brim portal, Brim Meter, 2-line Quickstart switcher, Custody onboarding, RAG Spike UI & Playwright E2E | **Done** | Added `GET /api/v1/virtual-keys` and BFF allowlist proxy `/api/brim/[...path]` |
| Task 5.2 | Full `docker-compose.yml`, Traefik L7 HTTP + `h2c` gRPC LB, `grpc.health.v1`, Prometheus/Tempo/Grafana provisioning, live `UsageSink` gRPC -> MongoDB & Chaos suite | **Done** | Remapped Traefik HTTP host port to `8000:80` due to local Apache on `:80`; `grafana` kept configured in Compose (host Docker Hub pull of `grafana/grafana:latest` timed out on a layer, verified core stack + Prometheus/Tempo/Traefik/workers/proxies live) |
| Task 5.3 | Free Hybrid Cloud Bicep (`infra/cloud/azure/main.bicep`), `README-deploy.md`, GitHub Actions CI & PR Cost Gate | **Done** | Validated with `bicep build` CLI (`v0.50.24`), `yaml.safe_load`, and FastAPI CI simulation |

## 2. What Went Well
- **Multi-Branch Git History & `h2c` gRPC Distribution:** Split Phase 5 cleanly across 3 feature branches merged via `--no-ff`. Proved live in Compose that a single persistent HTTP/2 channel to Traefik `:9091` distributes `UsageBatch` gRPC RPCs across both `worker-cron-1` and `worker-cron-2`, persisting 332+ events to MongoDB.
- **Real Browser & Full-Stack E2E:** Playwright (`chromium`) ran against a live Next.js 15 dev server (`:3000`) + FastAPI Control Plane (`:8001`) + PostgreSQL `pgvector` (`5433`) + Valkey (`6379`) + MongoDB (`27018`), validating Flow 1 and Flow 4 end-to-end.
- **Rigorous Independent Audit:** `Phase 5 Independent Reviewer` found 0 Critical, 3 High, 4 Medium, and 2 Low bugs across CI workflows, Bicep TLS/JWT parameters, Next.js build args, RAG citation contracts, and Grafana metric names — all resolved and re-verified before merge.

## 3. What Went Wrong & Obstacles Overcome
- **Windows Host Port `80` Collision:** Local `Apache/2.4.58` intercepted `127.0.0.1:80`; moved Traefik external web ingress to host port `8000:80` (`http://localhost:8000`).
- **Docker Hub Rate/TLS Drops:** Parallel pulls hit `TLS handshake timeout`; pulling base images sequentially resolved `traefik`, `prometheus`, `tempo`, `k6`, `node:22-alpine`, and `python:3.12-slim` (though `grafana/grafana:latest` stalled repeatedly on CDN layer `dd734ab27e8c`).
- **Live Worker Cron Leases Colliding With Integration Tests:** Background `worker-cron-1/2` containers legitimately hold the 45s `cron_leases` locks in Postgres while running, causing `test_distributed_cron_lease_prevents_split_brain_and_runs_jobs` to see active leases until workers are stopped.
- **Sandboxed Subagent Limitations:** The `flash` tester subagent's shell lacked `BypassSandbox`, causing `Access is denied` / timeouts on localhost Docker ports (`5433/6379/27018`), Docker Engine pipe, and Chromium/Next cache paths; full verification was re-run unsandboxed cleanly.

## 4. Fixes Applied From Independent Review
1. **CI Workflows (HIGH):** Fixed `.github/workflows/brim-pr-cost-gate.yml` request schema to match `CiSimulateRequest` (`baseline_avg_tokens`, `candidate_traces`, `max_token_growth_pct`) and added `fakeredis` to `.github/workflows/ci.yml`.
2. **Cloud gRPC TLS Support (HIGH):** Updated `UsageSink` (`services/proxy-gateway/brim_proxy/telemetry/usage_sink.py`) to auto-select TLS `secure_channel` when `BRIM_GRPC_TLS=true` or target ends in `:443`, matching Azure Container Apps `transport: 'http2'`.
3. **Web Portal Contracts & BFF Hardening (MEDIUM/LOW):** Injected `NEXT_PUBLIC_PROXY_BASE_URL` via Dockerfile `ARG` + Compose build arg; enforced BFF path allowlist (`/dev/token`, `/health/live`, `/api/v1/*`), same-origin check, and `redirect: "manual"`; aligned RAG UI with `{status, answer, citations: [{chunk_id, source_ref, quote}]}` and KPI/Brim Meter with `/api/v1/usage/summary?group_by=virtual_key`; fixed Grafana dashboard query labels (`status`, `brim_http_duration_seconds_bucket`) and Linux k6 `--add-host`.
4. **Known Boundary Retained:** `control-plane` (`InMemoryStore`) and `proxy-gateway` (`ProxyStore`) retain their documented `shortcut:` in-memory policy maps in this milestone; Compose proxy load testing uses deterministic `brm_vk_demo` seeded across replicas.

## 5. Verification Results (All Run After Final Code Edits)
| Check | Command | Result | Notes |
| :--- | :--- | :--- | :--- |
| Core Backend Suite | `.venv\Scripts\pytest.exe tests --ignore=tests/chaos -v` | **24 passed, 0 failed, 0 skipped** (`6.21s`) | Real Postgres 16 (`pgvector`), Valkey 8, MongoDB 8, gRPC, ONNX `bge-small` (run with `worker-cron-1/2` stopped & leases cleared) |
| Chaos & gRPC LB Suite | `$env:BRIM_CHAOS="1"; .venv\Scripts\pytest.exe tests/chaos/test_chaos_suite.py -v` | **3 passed, 0 failed** (`27.03s`) | Live Traefik `:8000`/`:9091`, 429 loop storm (`<100ms` over WSL2 loopback), `h2c` gRPC spread across `worker-cron-1/2`, `k6` `SIGKILL` (`<2%` eviction window, `0%` post-eviction) |
| Next.js Build & Playwright E2E | `npm run build && npx playwright test --reporter=list` | **PASS** (`build 2.8s`, `1 passed` in `15.6s`) | Live Chromium + Control Plane + `pgvector` validating Flows 1 & 4 |
| Cloud IaC & CI Validation | `bicep.exe build infra/cloud/azure/main.bicep`, `yaml.safe_load`, inline `/api/v1/ci/simulate` | **PASS** | `bicep v0.50.24`, valid YAML workflows, PR cost gate `PASS` |
