import os
from typing import Any

from fastapi import FastAPI

from app.auth.jwt_rbac import build_dev_auth_router, generate_dev_jwks
from app.routes import byoc, tenants, vault
from app.store import InMemoryStore
from brim_shared.errors import register_exception_handlers
from brim_shared.telemetry import setup_telemetry


