# Brim — Never Spill Past Your Limit

> **Brim** is a multi-tenant AI Spend, Flow & Reliability Gateway that prevents runaway LLM bills, eliminates duplicate inference via semantic caching, blocks agent loops mid-flight, and explains cost anomalies using RAG.

## Lazy-Load Doc Routing Table (Read Only What You Need)

| If you are working on... | Load ONLY this file |
| :--- | :--- |
| **Rules, token savings & phase reports** | [GEMINI.md](GEMINI.md) |
| **Understanding Brim from zero (Beginner)** | [01-beginner-guide-how-brim-works.md](docs/01-beginner-guide-how-brim-works.md) |
| **Brand, colors, UI & investor persona** | [brand-identity-and-design-system.md](docs/brand/brand-identity-and-design-system.md) |
| **User journeys & acceptance validation** | [user-flows-and-validation.md](docs/product/user-flows-and-validation.md) |
| **Overall architecture & C4 diagrams** | [2025-12-27-brim-system-design.md](docs/superpowers/specs/2025-12-27-brim-system-design.md) |
| **Architectural trade-offs (ADRs)** | [ADR-001](docs/adr/ADR-001-bounded-proxy-and-control-services.md) · [ADR-002](docs/adr/ADR-002-semantic-cache-and-loop-detection.md) · [ADR-003](docs/adr/ADR-003-three-mode-api-key-custody.md) · [ADR-004](docs/adr/ADR-004-postgres-outbox-and-async-billing.md) · [ADR-005](docs/adr/ADR-005-local-first-and-free-hybrid-cloud.md) |
| **API & OpenAI proxy contracts** | [openapi-and-contracts.md](docs/api/openapi-and-contracts.md) |
| **Database schema, RLS & partitions** | [database-schema-and-migrations.md](docs/data/database-schema-and-migrations.md) |
| **Key custody, STRIDE & OWASP LLM** | [key-custody-and-zero-trust.md](docs/security/key-custody-and-zero-trust.md) |
| **Local Docker, chaos & free cloud ops** | [local-dev-and-cloud-runbook.md](docs/operations/local-dev-and-cloud-runbook.md) |
| **Master plan & Phase 1–5 handoffs** | [2025-12-27-brim-master-plan.md](docs/superpowers/plans/2025-12-27-brim-master-plan.md) |


## Quick Status & Phase Reports (Phases 1–8+)

| Phase | Highlights | Report |
| :--- | :--- | :--- |
| **Phases 1–5** | Vault custody, Lua microcent caps, semantic cache, RAG explainer, gRPC workers, chaos suite & Bicep cloud | [Phase 1](docs/reports/phase-1-report.md) · [Phase 2](docs/reports/phase-2-report.md) · [Phase 3](docs/reports/phase-3-report.md) · [Phase 4](docs/reports/phase-4-report.md) · [Phase 5](docs/reports/phase-5-report.md) |
| **Phases 6–7** | Multi-page dark/light UI, Sculta 3D containment vessel, BFF `HttpOnly` auth, session persistence & CRUD | [Phase 6](docs/reports/phase-6-report.md) · [Phase 7](docs/reports/phase-7-report.md) |
| **Phase 8** | Pentest hardening, password/input constraints, consent-based invites, UI contrast & sticky sidebar | [Phase 8](docs/reports/phase-8-report.md) |
| **Kubernetes (`infra/k8s/`)** | Local `kind` + Kustomize manifests (`StatefulSet`, `HPA`, `NetworkPolicy`, isolated KEK Secrets) | [Runbook](docs/operations/local-dev-and-cloud-runbook.md) |
