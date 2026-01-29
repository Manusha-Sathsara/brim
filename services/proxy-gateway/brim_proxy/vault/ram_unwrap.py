import time
from collections import OrderedDict
from uuid import UUID

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


class RamKeyUnwrapper:
    """Unwraps DEKs solely inside proxy-gateway RAM with bounded 15s LRU cache."""

