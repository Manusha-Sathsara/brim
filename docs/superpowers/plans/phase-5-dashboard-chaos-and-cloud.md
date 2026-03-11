# Phase 5 Handoff: Brim Brand UI, Traefik LB, Chaos Suite & Free Hybrid Cloud IaC

- **Read Only:** `GEMINI.md`, `docs/brand/brand-identity-and-design-system.md`, `docs/product/user-flows-and-validation.md`, `docs/operations/local-dev-and-cloud-runbook.md`
- **Commit Window:** Apr 8 – Apr 28, 2026 (3–6 atomic commits/day)
- **User Flows Validated:** All 4 Flows end-to-end in browser + local multi-replica chaos tests + Bicep cloud build check.

## Tasks
### Task 5.1: Brim Web Portal (`apps/web/`, Next.js 15 + Brand Design System)
- **Files:** `apps/web/src/{app,components}/...`, `apps/web/tests/user-flows.spec.ts`
- **UI:** Obsidian-slate `#0B0F14` + Emerald `#10B981` + `JetBrains Mono` tabular KPIs, **Brim Meter** budget gauges, 2-line Quickstart snippet switcher, Vault Custody selector, RAG Spike Investigation chat.
- **Steps:** Write Playwright E2E covering Flow 1 & Flow 4 -> implement UI -> verify Playwright PASS -> commit.

### Task 5.2: Full Docker Compose, Traefik HTTP + `h2c` gRPC LB, Prometheus/Grafana/Tempo & Chaos Verification
- **Files:** `docker-compose.yml`, `infra/traefik/{traefik.yml,dynamic.yml}`, `infra/observability/...`, `tests/chaos/{k6_failover.js,test_chaos_suite.py}`
- **Steps:** Boot full stack -> run `k6` load + kill 1 `proxy-gateway` replica (`0` failed requests) + verify Traefik `h2c` L7 gRPC load balancing distributes `UsageBatch` streams across `2x worker-cron` replicas (no HTTP/2 pinning) + trigger loop storm (`429 LOOP_DETECTED`) + verify Grafana metrics & Tempo traces -> commit.

### Task 5.3: Free-Tier Hybrid Cloud IaC (`infra/cloud/`) & GitHub Actions CI/CD
- **Files:** `infra/cloud/azure/main.bicep` (ACA Consumption `minReplicas=0`, internal `transport: http2` for gRPC, Scheduled Cron Job, Budget Alerts `\$10/\$25/\$50`), `.github/workflows/{ci.yml,brim-pr-cost-gate.yml}`, `infra/cloud/README-deploy.md`
- **Steps:** Validate `az bicep build` + CI workflow syntax -> commit.

## Phase 5 Final Gate & Project Sign-Off
1. **Independent Tester (`flash`):** Run full local regression + Playwright E2E + Chaos tests.
2. **Independent Reviewer (`inherit`):** Full-branch audit against `2025-12-27-brim-system-design.md` and `key-custody-and-zero-trust.md`.
3. **Output:** Create `docs/reports/phase-5-report.md` summarizing the complete project.
