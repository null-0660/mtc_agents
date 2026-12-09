"""Пароли (bcrypt), сессии (JWT) и шифрование секретов пользователей (Fernet)."""
import base64
import hashlib
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from cryptography.fernet import Fernet, InvalidToken

from app.config import get_settings

COOKIE_NAME = "trinity_session"
_ALG = "HS256"


def hash_password(password: str) -> str:
    # bcrypt учитывает только первые 72 байта пароля
    return bcrypt.hashpw(password.encode("utf-8")[:72], bcrypt.gensalt()).decode("ascii")


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8")[:72], hashed.encode("ascii"))
    except ValueError:
        return False


def create_token(user_id: str) -> str:
    s = get_settings()
    now = datetime.now(timezone.utc)
    payload = {"sub": user_id, "iat": now, "exp": now + timedelta(days=s.jwt_ttl_days)}
    return jwt.encode(payload, s.resolved_secret(), algorithm=_ALG)


def decode_token(token: str) -> str | None:
    try:
        payload = jwt.decode(token, get_settings().resolved_secret(), algorithms=[_ALG])
    except jwt.PyJWTError:
        return None
    return payload.get("sub")


def _fernet() -> Fernet:
    s = get_settings()
    if s.fernet_key:
        return Fernet(s.fernet_key.encode("ascii"))
    digest = hashlib.sha256(("trinity-fernet:" + s.resolved_secret()).encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode("utf-8")).decode("ascii")


def decrypt(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return _fernet().decrypt(value.encode("ascii")).decode("utf-8")
    except InvalidToken:
        return None
