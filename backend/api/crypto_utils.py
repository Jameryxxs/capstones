import base64
import hashlib
from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


def _get_fernet():
    """
    Derives a stable 32-byte Fernet encryption key from Django's SECRET_KEY.
    Used to encrypt stored user credentials at rest so raw plaintext passwords
    are never written to the database.
    """
    secret_bytes = (settings.SECRET_KEY or "fishledger-fallback-key").encode("utf-8")
    digest = hashlib.sha256(secret_bytes).digest()
    fernet_key = base64.urlsafe_b64encode(digest)
    return Fernet(fernet_key)


def encrypt_secret(plaintext):
    if not plaintext:
        return None
    token = _get_fernet().encrypt(str(plaintext).encode("utf-8"))
    return token.decode("utf-8")


def decrypt_secret(token):
    if not token:
        return None
    try:
        raw = _get_fernet().decrypt(str(token).encode("utf-8"))
        return raw.decode("utf-8")
    except (InvalidToken, ValueError, TypeError):
        return None
