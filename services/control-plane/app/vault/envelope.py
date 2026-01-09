import os
from dataclasses import dataclass
from uuid import UUID

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


@dataclass(frozen=True, repr=False)
class WrappedKey:
    """Envelope-encrypted upstream secret; custom repr prevents accidental secret dumps."""

    wrapped_dek: bytes
    ciphertext: bytes
    nonce: bytes
    key_version: int
    masked_preview: str

    def __repr__(self) -> str:
        return f"WrappedKey(version={self.key_version}, preview={self.masked_preview!r})"


def mask_secret(plaintext: str) -> str:
    if len(plaintext) <= 8:
        return "****"
    return f"{plaintext[:4]}...{plaintext[-4:]}"


def encrypt_upstream_key(
    kek_pub_pem: bytes,
    tenant_id: UUID,
    key_id: UUID,
    version: int,
    plaintext: str,
) -> WrappedKey:
    """Encrypt key with per-secret 256-bit DEK (AES-GCM + tenant AAD) and wrap DEK via RSA-OAEP public KEK."""
    pub_key = serialization.load_pem_public_key(kek_pub_pem)
    if not isinstance(pub_key, rsa.RSAPublicKey):
        raise ValueError("KEK public key must be RSA")

    dek = AESGCM.generate_key(bit_length=256)
    nonce = os.urandom(12)
    aad = f"{tenant_id}:{key_id}:{version}".encode()
    ciphertext = AESGCM(dek).encrypt(nonce, plaintext.encode(), aad)

    wrapped_dek = pub_key.encrypt(
        dek,
        padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
    )
    return WrappedKey(
        wrapped_dek=wrapped_dek,
        ciphertext=ciphertext,
        nonce=nonce,
        key_version=version,
        masked_preview=mask_secret(plaintext),
    )
