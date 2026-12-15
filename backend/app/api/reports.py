"""Reports: JSON summary + CSV export of alerts."""
from __future__ import annotations

import csv
import io
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response

from app.core.database import SessionLocal
from app.models.db import Alert, Incident, Camera, DetectionEvent, RestrictedZone, utcnow
from app.api.deps import require_auth

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _summary(db, days: int) -> dict:
    now = datetime.utcnow()
    since = now - timedelta(days=days)
    return {
        "period_days": days,
        "generated_at": now.isoformat() + "Z",
        "cameras_total": db.query(Camera).count(),
        "cameras_online": db.query(Camera).filter(Camera.status == "online").count(),
        "alerts_total": db.query(Alert).filter(Alert.created_at >= since).count(),
        "alerts_open": db.query(Alert).filter(Alert.status == "open", Alert.created_at >= since).count(),
        "incidents_total": db.query(Incident).filter(Incident.created_at >= since).count(),
        "incidents_open": db.query(Incident).filter(Incident.status.notin_(["resolved", "closed"]), Incident.created_at >= since).count(),
        "detection_events": db.query(DetectionEvent).filter(DetectionEvent.timestamp >= since).count(),
        "zones_active": db.query(RestrictedZone).filter(RestrictedZone.enabled == True).count(),  # noqa: E712
    }


@router.get("/summary")
def summary(days: int = Query(default=7, ge=1, le=90)):
    db = SessionLocal()
    try:
        return _summary(db, days)
    finally:
        db.close()


@router.get("/alerts.csv")
def alerts_csv(days: int = Query(default=30, ge=1, le=365)):
    db = SessionLocal()
    try:
        since = datetime.utcnow() - timedelta(days=days)
        rows = db.query(Alert).filter(Alert.created_at >= since).order_by(Alert.created_at.desc()).all()
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["id", "camera", "category", "severity", "title", "status", "event_time"])
        cam_names = {c.id: c.name for c in db.query(Camera).all()}
        for a in rows:
            writer.writerow([
                a.id, cam_names.get(a.camera_id, f"camera:{a.camera_id}"), a.category, a.severity,
                a.title, a.status, a.event_time.isoformat() if a.event_time else "",
            ])
        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=ibvap_alerts_{days}d.csv"},
        )
    finally:
        db.close()


@router.get("/incidents.csv")
def incidents_csv(days: int = Query(default=30, ge=1, le=365)):
    db = SessionLocal()
    try:
        since = datetime.utcnow() - timedelta(days=days)
        rows = db.query(Incident).filter(Incident.created_at >= since).order_by(Incident.created_at.desc()).all()
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(["id", "camera", "type", "priority", "title", "status", "detected_at", "resolved_at"])
        cam_names = {c.id: c.name for c in db.query(Camera).all()}
        for i in rows:
            writer.writerow([
                i.id, cam_names.get(i.camera_id, f"camera:{i.camera_id}"), i.incident_type, i.priority,
                i.title, i.status,
                i.detected_at.isoformat() if i.detected_at else "",
                i.resolved_at.isoformat() if i.resolved_at else "",
            ])
        return Response(
            content=buf.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=ibvap_incidents_{days}d.csv"},
        )
    finally:
        db.close()
