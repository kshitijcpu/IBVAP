"""Shared API dependencies."""
from __future__ import annotations

from fastapi import Depends, HTTPException, Request
from app.core.security import get_current_user, require_authenticated
from app.models.db import User
from app.core.database import SessionLocal


def get_current_user_db(claims: dict = Depends(get_current_user)) -> User:
    """Resolve the bearer token to a DB user row."""
    if not claims:
        raise HTTPException(status_code=401, detail="Unauthorized")
    db = SessionLocal()
    try:
        user = db.get(User, int(claims["sub"]))
        if user is None:
            raise HTTPException(status_code=401, detail="Unauthorized")
        return user
    except ValueError:
        raise HTTPException(status_code=401, detail="Unauthorized")
    finally:
        db.close()


def require_auth(request: Request):
    return require_authenticated(request)


def require_write(claims: dict = Depends(require_authenticated)) -> dict:
    """Requires at least operator role for write actions."""
    from app.core.security import ROLE_LEVEL

    role = claims.get("role", "viewer")
    if ROLE_LEVEL.get(role, 0) < ROLE_LEVEL["operator"]:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return claims


def require_admin(claims: dict = Depends(require_authenticated)) -> dict:
    if claims.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin role required")
    return claims
