"""Alert helpers — creation/ack/resolve used by the pipeline and API."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from app.core.database import SessionLocal
from app.models.db import Alert, Incident

VALID_ALERT_STATUSES = {"open", "acknowledged", "resolved"}
VALID_INCIDENT_STATUSES = {"open", "investigating", "resolved", "closed"}


def alert_to_dict(db, alert: Alert) -> dict:
    from app.models.db import Camera

    cam = db.get(Camera, alert.camera_id)
    return {
        "id": alert.id,
        "camera_id": alert.camera_id,
        "camera_name": cam.name if cam else None,
        "category": alert.category,
        "severity": alert.severity,
        "title": alert.title,
        "description": alert.description,
        "status": alert.status,
        "snapshot_path": alert.snapshot_path,
        "event_time": alert.event_time,
        "acknowledged_at": alert.acknowledged_at,
        "resolved_at": alert.resolved_at,
        "acknowledged_by": alert.acknowledged_by,
        "created_at": alert.created_at,
    }


def incident_to_dict(db, inc: Incident) -> dict:
    from app.models.db import Camera

    cam = db.get(Camera, inc.camera_id)
    return {
        "id": inc.id,
        "camera_id": inc.camera_id,
        "camera_name": cam.name if cam else None,
        "alert_id": inc.alert_id,
        "title": inc.title,
        "incident_type": inc.incident_type,
        "status": inc.status,
        "priority": inc.priority,
        "description": inc.description,
        "snapshot_path": inc.snapshot_path,
        "resolution_notes": inc.resolution_notes,
        "detected_at": inc.detected_at,
        "created_at": inc.created_at,
        "resolved_at": inc.resolved_at,
    }
