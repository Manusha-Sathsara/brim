# ADR-005: Local-First Docker Compose + Free-Tier Hybrid Cloud Deployment

- **Status:** Accepted
- **Context:** Must run and chaos-test 100% locally first (including simulated AI traffic without paid API spend), preserve the \$100 Azure for Students cap, and scale smoothly on investor funding.
- **Decision:**
  1. **Local:** `docker compose` (`Traefik`, `2x proxy-gateway`, `control-plane`, `worker-cron`, `web`, `mock-llm`, `Postgres 16 + pgvector`, `Valkey`, `Prometheus/Grafana/Tempo`, optional `Ollama`).
  2. **Free Hybrid Cloud (US East Pinned):** Cloudflare Pages + Transform Rules (strip `X-Internal-*`/`X-Tenant-*`) -> Azure Container Apps Consumption (`minReplicas=0` with `10s` SDK cold-start tolerance / warmup cron, or `minReplicas=1` during active demos on \$100 student credit; budget alerts \$10/\$25/\$50) -> Neon Free (`aws-us-east-1`) -> Upstash Redis Free (`us-east-1`) -> Clerk/Auth0 Free OIDC -> Azure Key Vault / ACA Secret Store (`BRIM_KEK_PRIVATE_PEM` isolated to `proxy-gateway`) -> Groq/Gemini Free -> Grafana Cloud Free.
  3. **Investor Scale:** Single-VNet Azure IaC consolidation (`ACA Dedicated + Azure Postgres + Azure Redis + Azure Key Vault HSM`).
