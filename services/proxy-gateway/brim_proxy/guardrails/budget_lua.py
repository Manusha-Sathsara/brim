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
