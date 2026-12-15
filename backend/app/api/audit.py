"""Audit log listing (admin/operator)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query

from app.core.database import SessionLocal
from app.models.db import AuditLog
from app.api.deps import require_auth

router = APIRouter(prefix="/api/audit", tags=["audit"])


@router.get("")
def list_audit(limit: int = Query(default=50, le=200), offset: int = Query(default=0, ge=0)):
    db = SessionLocal()
    try:
        rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).offset(offset).limit(limit).all()
        return [
            {
                "id": a.id,
                "actor": a.actor,
                "action": a.action,
                "resource": a.resource,
                "details": a.details,
                "created_at": a.created_at.isoformat() + "Z",
            }
            for a in rows
        ]
    finally:
        db.close()
