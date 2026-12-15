"""Alerts: list, filter, get, ack/resolve."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func

from app.core.database import SessionLocal
from app.models.db import Alert, Camera
from app.models.schemas import AlertOut, AlertUpdate
from app.alerts.service import alert_to_dict
from app.api.deps import require_write

router = APIRouter(prefix="/api/alerts", tags=["alerts"])

CATEGORIES = {"zone_entry", "person_detected", "vehicle_detected", "night_movement", "camera_disconnected"}


@router.get("", response_model=list[AlertOut])
def list_alerts(
    category: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    camera_id: Optional[int] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=100, le=500),
    offset: int = Query(default=0, ge=0),
):
    db = SessionLocal()
    try:
        query = db.query(Alert)
        if category:
            if category not in CATEGORIES:
                raise HTTPException(status_code=400, detail=f"Unknown category. Valid: {sorted(CATEGORIES)}")
            query = query.filter(Alert.category == category)
        if status:
            query = query.filter(Alert.status == status)
        if camera_id is not None:
            query = query.filter(Alert.camera_id == camera_id)
        if severity:
            query = query.filter(Alert.severity == severity)
        if q:
            like = f"%{q}%"
            query = query.filter((Alert.title.ilike(like)) | (Alert.description.ilike(like)))
        total = query.count()
        rows = query.order_by(Alert.created_at.desc()).offset(offset).limit(limit).all()
        return [alert_to_dict(db, a) for a in rows]
    finally:
        db.close()


@router.get("/stats")
def alert_stats():
    db = SessionLocal()
    try:
        total = db.query(func.count(Alert.id)).scalar() or 0
        by_status = dict(db.query(Alert.status, func.count(Alert.id)).group_by(Alert.status).all())
        by_category = dict(db.query(Alert.category, func.count(Alert.id)).group_by(Alert.category).all())
        return {
            "total": total,
            "by_status": by_status,
            "by_category": by_category,
        }
    finally:
        db.close()


@router.get("/{alert_id}", response_model=AlertOut)
def get_alert(alert_id: int):
    db = SessionLocal()
    try:
        a = db.get(Alert, alert_id)
        if a is None:
            raise HTTPException(status_code=404, detail="Alert not found")
        return alert_to_dict(db, a)
    finally:
        db.close()


@router.patch("/{alert_id}", response_model=AlertOut)
def update_alert(alert_id: int, body: AlertUpdate, claims: dict = Depends(require_write)):
    db = SessionLocal()
    try:
        a = db.get(Alert, alert_id)
        if a is None:
            raise HTTPException(status_code=404, detail="Alert not found")
        if body.status:
            if body.status not in {"open", "acknowledged", "resolved"}:
                raise HTTPException(status_code=400, detail="Invalid status. Valid: open, acknowledged, resolved")
            if body.status == "acknowledged" and a.status != "acknowledged":
                a.acknowledged_at = datetime.utcnow()
                a.acknowledged_by = claims.get("sub")
            if body.status == "resolved" and a.status != "resolved":
                a.resolved_at = datetime.utcnow()
            a.status = body.status
        a.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(a)
        try:
            from app.services.audit import log as audit_log

            audit_log(claims.get("sub", "operator"), "alert.update", f"alert:{a.id}", a.status)
        except Exception:
            pass
        return alert_to_dict(db, a)
    finally:
        db.close()
