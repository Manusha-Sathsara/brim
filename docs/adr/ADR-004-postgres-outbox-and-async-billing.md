# ADR-004: Redis Atomic Microcent Reservation + Postgres Outbox / `SKIP LOCKED` Rollups

- **Status:** Accepted
- **Context:** Writing synchronous Postgres billing rows on every LLM request adds latency, while polling Redis (`BRPOP`/`XREAD`) via Celery/BullMQ burns Upstash's 500k/mo free command limit while idle.
- **Decision:**
  1. **Exact Unit:** `1 USD = 100_000_000 microcents` (`1e8`); `model_pricing` stores `*_microcents_per_1m` tokens.
  2. Hot-path budget enforcement uses **single-roundtrip Redis Lua scripts** tracking dual keys (`day:{vk_id}:{YYYYMMDD}` and `mon:{vk_id}:{YYYYMM}`) plus key revocation status (`brm:revoked:{vk_hash}`), hydrating from Postgres on cold Redis miss via `SETNX` lock.
  3. `proxy-gateway` injects `stream_options: {"include_usage": true}` on streams, falls back to local `tiktoken` counting on mid-stream disconnects, and flushes deterministic-UUID `usage_events` (`ON CONFLICT DO NOTHING`) asynchronously every 250 ms.
  4. `worker-cron` drains outbox work via `SECURITY DEFINER` Postgres `SKIP LOCKED` + `cron_leases`, and reconciles only closed intervals `>60s` old (zero idle Redis polling).
- **Consequences:** Prevents concurrent burst overspend (`<2 ms` check) while keeping Upstash Redis usage purely request-driven.
