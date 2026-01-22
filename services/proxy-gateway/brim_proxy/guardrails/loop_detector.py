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
