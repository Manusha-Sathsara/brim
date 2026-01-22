from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timezone
import asyncio
import uuid

import redis.asyncio as aioredis

_RESERVE_LUA = """
if redis.call('GET', KEYS[1]) == '1' then
    return {-1, 0}
end
local day_val = redis.call('GET', KEYS[2])
local mon_val = redis.call('GET', KEYS[3])
if (not day_val) or (not mon_val) then
    return {-2, 0}
end
local day_spend = tonumber(day_val)
local mon_spend = tonumber(mon_val)
local est = tonumber(ARGV[1])
local daily_cap = tonumber(ARGV[2])
local monthly_cap = tonumber(ARGV[3])
if est < 0 then
    return {0, 0}
end
if (day_spend >= daily_cap) or (mon_spend >= monthly_cap) or (day_spend + est > daily_cap) or (mon_spend + est > monthly_cap) then
    local rem = math.min(daily_cap - day_spend, monthly_cap - mon_spend)
    return {0, math.max(0, rem)}
end
local new_day = redis.call('INCRBY', KEYS[2], est)
local new_mon = redis.call('INCRBY', KEYS[3], est)
local rem = math.min(daily_cap - new_day, monthly_cap - new_mon)
return {1, math.max(0, rem)}
"""

_RECONCILE_LUA = """
local delta = tonumber(ARGV[1])
local new_day = redis.call('INCRBY', KEYS[1], delta)
if new_day < 0 then
    redis.call('SET', KEYS[1], 0, 'EX', 172800)
    new_day = 0
elseif redis.call('TTL', KEYS[1]) == -1 then
    redis.call('EXPIRE', KEYS[1], 172800)
end
local new_mon = redis.call('INCRBY', KEYS[2], delta)
if new_mon < 0 then
    redis.call('SET', KEYS[2], 0, 'EX', 3024000)
    new_mon = 0
elseif redis.call('TTL', KEYS[2]) == -1 then
    redis.call('EXPIRE', KEYS[2], 3024000)
end
return {new_day, new_mon}
"""


@dataclass(frozen=True)
class BudgetDecision:
    allowed: bool
    remaining_microcents: int
    reason: str = "OK"
    day_key: str = ""
    mon_key: str = ""


class BudgetManager:
    """Single-roundtrip Redis Lua dual-cap budget manager with cold-start Postgres hydration."""

    def __init__(
        self,
        redis_client: aioredis.Redis,
        hydrate_fn: Callable[[uuid.UUID], Awaitable[tuple[int, int]]] | None = None,
    ) -> None:
        self._r = redis_client
        self._hydrate_fn = hydrate_fn
        self._reserve_script = redis_client.register_script(_RESERVE_LUA)
        self._reconcile_script = redis_client.register_script(_RECONCILE_LUA)

    @staticmethod
    def _window_keys(vk_id: uuid.UUID) -> tuple[str, str]:
        now = datetime.now(timezone.utc)
        return f"brm:spend:day:{vk_id}:{now:%Y%m%d}", f"brm:spend:mon:{vk_id}:{now:%Y%m}"

    async def _hydrate(self, vk_id: uuid.UUID, day_key: str, mon_key: str) -> None:
        lock_key = f"brm:hydrate:{vk_id}"
        acquired = await self._r.set(lock_key, "1", nx=True, ex=5)
        if not acquired:
            await asyncio.sleep(0.05)
            return
        try:
            day_spend, mon_spend = await self._hydrate_fn(vk_id) if self._hydrate_fn else (0, 0)
            pipe = self._r.pipeline()
            pipe.set(day_key, day_spend, ex=172800, nx=True)
            pipe.set(mon_key, mon_spend, ex=3024000, nx=True)
            await pipe.execute()
        finally:
            await self._r.delete(lock_key)

    async def reserve(
        self,
        vk_id: uuid.UUID,
        vk_hash: str,
        est_microcents: int,
        daily_cap: int,
        monthly_cap: int,
    ) -> BudgetDecision:
        if est_microcents < 0:
            return BudgetDecision(False, 0, "INVALID_ESTIMATE")
        rev_key = f"brm:revoked:{vk_hash}"
        day_key, mon_key = self._window_keys(vk_id)
        for attempt in range(10):
            code, rem = await self._reserve_script(
                keys=[rev_key, day_key, mon_key],
                args=[est_microcents, daily_cap, monthly_cap],
            )
            if code == -1:
                return BudgetDecision(False, 0, "KEY_REVOKED", day_key, mon_key)
            if code == -2:
                await self._hydrate(vk_id, day_key, mon_key)
                if attempt > 0:
                    await asyncio.sleep(min(0.1 * attempt, 0.3))
                continue
            if code == 0:
                return BudgetDecision(False, int(rem), "BUDGET_EXCEEDED", day_key, mon_key)
            return BudgetDecision(True, int(rem), "OK", day_key, mon_key)
        return BudgetDecision(False, 0, "HYDRATION_TIMEOUT", day_key, mon_key)

    async def reconcile(
        self,
        vk_id: uuid.UUID,
        reserved: int,
        actual: int,
        day_key: str | None = None,
        mon_key: str | None = None,
    ) -> tuple[int, int]:
        delta = actual - reserved
        dk, mk = (day_key, mon_key) if (day_key and mon_key) else self._window_keys(vk_id)
        new_day, new_mon = await self._reconcile_script(keys=[dk, mk], args=[delta])
        return int(new_day), int(new_mon)
