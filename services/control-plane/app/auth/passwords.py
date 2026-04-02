import hashlib
import hmac
import secrets


def hash_password(password: str) -> str:
    """Hash a password using salted scrypt (`N=16384, r=8, p=1`)."""
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return f"scrypt$16384$8$1${salt.hex()}${digest.hex()}"


