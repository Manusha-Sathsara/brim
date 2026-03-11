import asyncio
import os
import uuid

import pytest
from pymongo import AsyncMongoClient
from sqlalchemy import text

from brim_shared.db import make_async_engine, make_sessionmaker
from brim_worker.consumer import drain_outbox_once
from brim_worker.cron.jobs import run_all_cron_jobs_once
from brim_worker.cron.scheduler import acquire_cron_lease

ADMIN_URL = os.environ.get("BRIM_PG_ADMIN_URL", "postgresql+asyncpg://brim_admin:brim_dev_password@127.0.0.1:5433/brim")
APP_URL = os.environ.get("BRIM_PG_APP_URL", "postgresql+asyncpg://brim_app:brim_app_password@127.0.0.1:5433/brim")
MONGO_URL = os.environ.get("BRIM_MONGO_URL", "mongodb://127.0.0.1:27018")


