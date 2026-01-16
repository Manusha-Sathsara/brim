import hashlib
import uuid

import fakeredis.aioredis
import pytest
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi.testclient import TestClient

from app.main import create_app
from app.vault.envelope import encrypt_upstream_key
from app.vault.ssrf import validate_custom_base_url
from brim_shared.errors import ProblemDetailError


def _gen_rsa_pair() -> tuple[bytes, rsa.RSAPrivateKey]:
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pub_pem = priv.public_key().public_bytes(
        serialization.Encoding.PEM,
        serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    return pub_pem, priv


def test_envelope_encryption_and_aad_tenant_swap_fails() -> None:
    pub_pem, priv = _gen_rsa_pair()
    t1, t2, key_id = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    secret = "sk-proj-supersecret-1234567890ABCD"

    wrapped = encrypt_upstream_key(pub_pem, tenant_id=t1, key_id=key_id, version=1, plaintext=secret)
    assert secret not in repr(wrapped)
    assert wrapped.masked_preview == "sk-p...ABCD"

    dek = priv.decrypt(
        wrapped.wrapped_dek,
        padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
    )
    plain = AESGCM(dek).decrypt(wrapped.nonce, wrapped.ciphertext, f"{t1}:{key_id}:1".encode())
    assert plain.decode() == secret

    with pytest.raises(InvalidTag):
        AESGCM(dek).decrypt(wrapped.nonce, wrapped.ciphertext, f"{t2}:{key_id}:1".encode())


@pytest.mark.asyncio
async def test_ssrf_blocks_cgnat_imds_userinfo_backslash_and_nxdomain() -> None:
    for bad in [
