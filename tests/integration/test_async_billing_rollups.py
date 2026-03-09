import os
import time
import uuid

import httpx
import grpc
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from pymongo import AsyncMongoClient
from sqlalchemy import text

from app.main import create_app
from brim_proxy.telemetry.usage_sink import UsageSink
from brim_shared.db import make_async_engine, make_sessionmaker
from brim_shared.grpc_auth import sign_grpc_metadata
from brim_worker.grpc_server import serve_grpc_in_process

MONGO_URL = os.environ.get("BRIM_MONGO_URL", "mongodb://127.0.0.1:27018")
ADMIN_URL = os.environ.get("BRIM_PG_ADMIN_URL", "postgresql+asyncpg://brim_admin:brim_dev_password@127.0.0.1:5433/brim")


async def _mongo_available() -> bool:
    client = AsyncMongoClient(MONGO_URL, serverSelectionTimeoutMS=1500)
    try:
        await client.admin.command("ping")
        return True
    except Exception:
        return False
    finally:
        await client.close()


@pytest.mark.asyncio
async def test_grpc_usage_streaming_dedup_mongo_and_byoc_usage() -> None:
    if not await _mongo_available():
        pytest.skip("MongoDB not reachable on 127.0.0.1:27018")

    mongo = AsyncMongoClient(MONGO_URL)
    db = mongo["brim_test_" + uuid.uuid4().hex[:6]]
    pg_eng = make_async_engine(ADMIN_URL)
    pg_sm = make_sessionmaker(pg_eng)
    secret = "internal-grpc-secret"

