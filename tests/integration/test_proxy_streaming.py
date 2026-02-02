import json
import uuid

import httpx
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from app.vault.envelope import encrypt_upstream_key
from brim_mock_llm.main import create_mock_llm_app
from brim_proxy.main import PolicyRecord, ProxyStore, create_proxy_app


def _gen_rsa_pem_pair() -> tuple[bytes, bytes]:
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    priv_pem = priv.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    pub_pem = priv.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    return pub_pem, priv_pem


@pytest.mark.asyncio
