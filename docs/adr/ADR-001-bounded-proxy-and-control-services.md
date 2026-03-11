# ADR-001: Bounded 4-Service Architecture (`proxy-gateway` Separated From `control-plane`)

- **Status:** Accepted
- **Context:** An AI proxy sits on every live LLM inference call (`<15 ms` budget), whereas dashboard CRUD, Vault key creation, CI/CD simulation, and RAG cost investigation are heavier management workloads.
- **Decision:**
  1. Split backend into `api-gateway` (Traefik LB), `proxy-gateway` (stateless hot-path inference proxy), `control-plane` (management + CI + RAG), and `worker-cron` (async rollups + cron + gRPC telemetry server).
  2. Use **Hybrid REST + Internal gRPC**: keep public `/v1/*` and `/api/v1/*` on HTTP/REST+JSON+SSE (for 2-line OpenAI SDK, browser, and Postman compatibility), and use **gRPC over HTTP/2 + Protobuf (`h2c` L7 load-balanced via Traefik / ACA Envoy)** for internal high-throughput `TelemetryIngestService` streaming and `WorkerControlService` RPCs.
- **Consequences:** Allows scaling `proxy-gateway` replicas independently, isolates KMS **unwrap** permissions strictly to `proxy-gateway` RAM, cuts internal telemetry serialization overhead via persistent HTTP/2 binary streaming, and supports **BYOC self-hosting** of `proxy-gateway` in customer VPCs.
