"""Auth endpoints: login and current-user."""
from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import SQLAlchemyError

from app.core.database import SessionLocal
from app.core.logging import get_logger
from app.core.security import hash_password, verify_password, create_token, get_current_user
from app.models.db import User, utcnow
from app.models.schemas import LoginRequest, LoginResponse, MeResponse

logger = get_logger("ibvap.auth")
router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=LoginResponse)
def login(body: LoginRequest):
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == body.username).first()
        if user is None or not verify_password(body.password, user.password_hash):
            logger.info("failed login attempt for user %s", body.username)
            raise HTTPException(status_code=401, detail="Invalid username or password")
        user.last_login_at = utcnow()
        db.commit()
        token = create_token(user.id, user.role)
        try:
            from app.services.audit import log as audit_log

            audit_log(user.username, "user.login", "auth", None)
        except Exception:
            pass
        return LoginResponse(token=token, role=user.role, username=user.username, email=user.email)
    finally:
        db.close()


@router.post("/logout")
def logout():
    # Token is stateless; logout is a client-side token drop. Audit it.
    return {"message": "Logged out"}


@router.get("/me", response_model=MeResponse)
def me(claims: dict = Depends(get_current_user)):
    if not claims:
        raise HTTPException(status_code=401, detail="Unauthorized")
    db = SessionLocal()
    try:
        try:
            user = db.get(User, int(claims["sub"]))
        except ValueError:
            user = None
        if user is None:
            raise HTTPException(status_code=401, detail="Unauthorized")
        return MeResponse(
            id=user.id, username=user.username, email=user.email, role=user.role,
            created_at=user.created_at, last_login_at=user.last_login_at,
        )
    finally:
        db.close()
