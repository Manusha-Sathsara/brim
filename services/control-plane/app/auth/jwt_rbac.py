from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import uuid
from typing import Callable

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import APIRouter, Depends, Header, Request
from pydantic import BaseModel

from brim_shared.errors import ProblemDetailError

ROLES = {"OWNER", "ADMIN", "FINOPS", "DEVELOPER", "AUDITOR"}


@dataclass(frozen=True)
class Principal:
    user_id: uuid.UUID
    tenant_id: uuid.UUID | None
    role: str
    email: str


