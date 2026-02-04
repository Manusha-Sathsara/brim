import hashlib
import time
import uuid

import redis.asyncio as aioredis

_LOOP_LUA = """
local key = KEYS[1]
local now_ms = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local max_repeats = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', now_ms - window_ms)
local count = redis.call('ZCARD', key)
if count >= max_repeats then
    return 0
end
redis.call('ZADD', key, now_ms, member)
redis.call('PEXPIRE', key, window_ms)
return 1
"""


class LoopDetector:
    """Sliding-window Redis ZSET loop detector preventing runaway agent recursion."""

    def __init__(self, redis_client: aioredis.Redis) -> None:
        self._script = redis_client.register_script(_LOOP_LUA)

    async def check_and_record(
        self,
        vk_id: uuid.UUID,
        session_id: str | None,
        prompt_sig: str,
        fallback_ctx: str = "",
        max_repeats: int = 6,
        window_s: int = 20,
    ) -> bool:
        sess = session_id or hashlib.sha256(fallback_ctx.encode()).hexdigest()[:16]
        sig_hash = hashlib.sha256(prompt_sig.encode()).hexdigest()[:16]
        key = f"brm:loop:{vk_id}:{sess}:{sig_hash}"
        now_ms = int(time.time() * 1000)
        allowed = await self._script(
            keys=[key],
            args=[now_ms, window_s * 1000, max_repeats, f"{now_ms}:{uuid.uuid4().hex[:8]}"],
        )
        return int(allowed) == 1
