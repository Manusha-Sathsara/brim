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

