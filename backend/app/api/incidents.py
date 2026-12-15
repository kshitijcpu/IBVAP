"""Incidents: list, get, update/resolve."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.database import SessionLocal
from app.models.db import Incident
from app.models.schemas import IncidentOut, IncidentUpdate
from app.alerts.service import incident_to_dict
from app.api.deps import require_write

router = APIRouter(prefix="/api/incidents", tags=["incidents"])


@router.get("", response_model=list[IncidentOut])
def list_incidents(
    status: Optional[str] = Query(default=None),
    type: Optional[str] = Query(default=None),
    camera_id: Optional[int] = Query(default=None),
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=100, le=500),
    offset: int = Query(default=0, ge=0),
):
    db = SessionLocal()
    try:
        query = db.query(Incident)
        if status:
            query = query.filter(Incident.status == status)
        if type:
            query = query.filter(Incident.incident_type == type)
        if camera_id is not None:
            query = query.filter(Incident.camera_id == camera_id)
        if q:
            query = query.filter(
                (Incident.title.ilike(f"%{q}%")) | (Incident.description.ilike(f"%{q}%"))
            )
        rows = query.order_by(Incident.created_at.desc()).offset(offset).limit(limit).all()
        return [incident_to_dict(db, i) for i in rows]
    finally:
        db.close()


@router.get("/{incident_id}", response_model=IncidentOut)
def get_incident(incident_id: int):
    db = SessionLocal()
    try:
        inc = db.get(Incident, incident_id)
        if inc is None:
            raise HTTPException(status_code=404, detail="Incident not found")
        return incident_to_dict(db, inc)
    finally:
        db.close()


@router.patch("/{incident_id}", response_model=IncidentOut)
def update_incident(incident_id: int, body: IncidentUpdate, claims: dict = Depends(require_write)):
    db = SessionLocal()
    try:
        inc = db.get(Incident, incident_id)
        if inc is None:
            raise HTTPException(status_code=404, detail="Incident not found")
        if body.status:
            if body.status not in {"open", "investigating", "resolved", "closed"}:
                raise HTTPException(status_code=400, detail="Invalid status")
            if body.status == "resolved" and inc.status != "resolved":
                inc.resolved_at = datetime.utcnow()
            inc.status = body.status
        if body.priority:
            if body.priority not in {"low", "medium", "high", "critical"}:
                raise HTTPException(status_code=400, detail="Invalid priority")
            inc.priority = body.priority
        if body.resolution_notes is not None:
            inc.resolution_notes = body.resolution_notes
        db.commit()
        db.refresh(inc)
        try:
            from app.services.audit import log as audit_log

            audit_log(claims.get("sub", "operator"), "incident.update", f"incident:{inc.id}", inc.status)
        except Exception:
            pass
        return incident_to_dict(db, inc)
    finally:
        db.close()
