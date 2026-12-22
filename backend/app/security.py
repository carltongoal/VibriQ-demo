"""Password hashing and session tokens."""

import hashlib
import secrets
import threading

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128

_hasher = PasswordHasher()
# Verified when an account does not exist, so that the response takes the same time.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe())

# Each check deliberately uses 64 MB. Without a limit, a burst of sign-in requests could
# exhaust the container's memory.
_CONCURRENT_CHECKS = threading.BoundedSemaphore(4)
_CHECK_WAIT_S = 5


class PasswordCheckBusyError(RuntimeError):
    """Too many password checks are already running."""


def hash_password(password: str) -> str:
    if not MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH:
        raise ValueError(
            f"Passwords must have {MIN_PASSWORD_LENGTH} to {MAX_PASSWORD_LENGTH} characters"
        )
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str | None) -> bool:
    if not _CONCURRENT_CHECKS.acquire(timeout=_CHECK_WAIT_S):
        raise PasswordCheckBusyError
    try:
        _hasher.verify(password_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    finally:
        _CONCURRENT_CHECKS.release()
    return password_hash is not None


def needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> bytes:
    """A fast hash is enough because the token is 256 random bits, not a chosen password."""
    return hashlib.sha256(token.encode()).digest()
