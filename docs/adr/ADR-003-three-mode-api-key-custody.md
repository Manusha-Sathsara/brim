# ADR-003: Three-Mode API Key Custody (`ZERO_CUSTODY` / `ENVELOPE_VAULT` / `BYOC`)

- **Status:** Accepted
- **Context:** Enterprise buyers and investors scrutinize AI gateways for single-point key breach risk ("If Brim is breached, do attackers get every customer's OpenAI key?").
- **Decision:** Support three explicit custody modes per workspace:
  1. `ZERO_CUSTODY` (upstream key passed via `X-Upstream-Authorization` or composite `brm_zc_<policy>:<sk>` token in RAM only; zero persistence).
  2. `ENVELOPE_VAULT` (per-key 256-bit DEK asymmetrically wrapped by KMS/RSA-OAEP KEK; AES-256-GCM bound with canonical `aad = f"{tenant_id}:{key_id}:{key_version}"`; unwrap restricted strictly to `proxy-gateway` RAM).
  3. `BYOC_SELF_HOSTED` (stateless `proxy-gateway` runs in customer VPC; pulls policy snapshot via `GET /api/v1/byoc/policy` and posts anonymized counts via `POST /api/v1/byoc/usage`).
- **Consequences:** Removes the enterprise trust blocker without sacrificing Virtual Key ergonomics for teams that want managed rotation.
