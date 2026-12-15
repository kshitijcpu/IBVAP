"""Audit logging helper. Never logs RTSP URLs or tokens."""
from __future__ import annotations

from app.models.db import AuditLog
from app.core.database import SessionLocal
from app.core.logging import get_logger

logger = get_logger("ibvap.audit")


def log(actor: str, action: str, resource: str | None = None, details: str | None = None) -> None:
    try:
        db = SessionLocal()
        try:
            db.add(AuditLog(actor=actor or "system", action=action, resource=resource, details=details))
            db.commit()
        finally:
            db.close()
    except Exception as exc:  # never crash the caller because of audit failure
        logger.warning("audit log failed: %s", exc)
