from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import json
from collections.abc import AsyncIterator
from typing import Any
from uuid import UUID

import redis.asyncio as aioredis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from brim_proxy.cache.embedder import LocalEmbedder
from brim_shared.db import tenant_scoped_session

