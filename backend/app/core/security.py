"""Security helpers: password hashing, HMAC tokens, auth dependencies, RBAC.

Passwords are hashed with PBKDF2-HMAC-SHA256 (no external dependency).
Tokens are compact HMAC-signed grants carrying the user id, role and expiry.
RTSP stream URLs are never returned by the API layer; this module never logs them.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings

_PBKDF2_ITERATIONS = 260_000
_bearer = HTTPBearer(auto_error=False)

# Roles ordered by privilege
ROLE_LEVEL = {"viewer": 1, "operator": 2, "admin": 3}


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode(), _PBKDF2_ITERATIONS)
    return f"pbkdf2${_PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, iterations, salt, expected = stored.split("$")
        if scheme != "pbkdf2":
            return False
        dk = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt.encode(), int(iterations)
        ).hex()
        return hmac.compare_digest(dk, expected)
    except Exception:
        return False


def _b64e(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode("ascii")


def _b64d(s: str) -> bytes:
    pad = "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode(s + pad)


def _sign(payload: bytes) -> str:
    return _b64e(hmac.new(settings.jwt_secret.encode(), payload, hashlib.sha256).digest())


def create_token(user_id: int, role: str) -> str:
    payload = {"sub": str(user_id), "role": role, "exp": int(time.time()) + settings.token_ttl_hours * 3600}
    raw = _b64e(json.dumps(payload, separators=(",", ":")).encode())
    return f"{raw}.{_sign(raw.encode())}"


def decode_token(token: str) -> dict | None:
    try:
        raw, sig = token.split(".")
        if hmac.compare_digest(_sign(raw.encode()), sig):
            payload = json.loads(_b64d(raw))
            if int(payload.get("exp") or 0) >= time.time():
                return payload
    except Exception:
        return None
    return None


def claims_from_request(request: Request, creds: HTTPAuthorizationCredentials | None):
    if not creds:
        return None
    return decode_token(creds.credentials)


def get_current_user(request: Request, creds: HTTPAuthorizationCredentials | None = Depends(_bearer)):
    """FastAPI dependency -> current user claims dict or None."""
    return claims_from_request(request, creds)


def require_role(*roles: str):
    required = max(ROLE_LEVEL[r] for r in roles)

    def _dep(request: Request, creds: HTTPAuthorizationCredentials | None = Depends(_bearer)):
        payload = claims_from_request(request, creds)
        if not payload:
            raise HTTPException(status_code=401, detail="Unauthorized")
        role = payload.get("role", "viewer")
        if ROLE_LEVEL.get(role, 0) < required:
            raise HTTPException(status_code=403, detail="Insufficient permissions")
        return payload

    return _dep


def require_authenticated(request: Request, creds: HTTPAuthorizationCredentials | None = Depends(_bearer)):
    payload = claims_from_request(request, creds)
    if not payload:
        raise HTTPException(status_code=401, detail="Unauthorized")
    return payload
