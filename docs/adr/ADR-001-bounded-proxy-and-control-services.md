# ADR-001: Bounded 4-Service Architecture (`proxy-gateway` Separated From `control-plane`)

- **Status:** Accepted
- **Context:** An AI proxy sits on every live LLM inference call (`<15 ms` budget), whereas dashboard CRUD, Vault key creation, CI/CD simulation, and RAG cost investigation are heavier management workloads.
- **Decision:** Split backend into `api-gateway` (Traefik LB), `proxy-gateway` (stateless hot-path inference proxy), `control-plane` (management + CI + RAG), and `worker-cron` (async rollups + cron).
- **Consequences:** Allows scaling `proxy-gateway` replicas independently, isolates KMS **unwrap** permissions strictly to `proxy-gateway` RAM, and supports future **BYOC self-hosting** of just `proxy-gateway` in customer VPCs.
