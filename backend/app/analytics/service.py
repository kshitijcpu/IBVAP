"""Analytics service — aggregates from real DB tables. Nothing is fabricated."""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import func

from app.core.config import settings
from app.models.db import DetectionEvent, Alert, Incident, Camera, RestrictedZone, VideoFile


def get_overview(db, manager) -> dict:
    total_cameras = db.query(func.count(Camera.id)).scalar() or 0
    online_cameras = db.query(func.count(Camera.id)).filter(Camera.status == "online").scalar() or 0
    offline_cameras = db.query(func.count(Camera.id)).filter(Camera.status != "online").scalar() or 0

    people_events = db.query(func.count(DetectionEvent.id)).filter(
        DetectionEvent.class_id == 0
    ).scalar() or 0
    vehicle_events = db.query(func.count(DetectionEvent.id)).filter(
        DetectionEvent.class_id.in_(list(settings.vehicle_classes))
    ).scalar() or 0

    incidents_total = db.query(func.count(Incident.id)).scalar() or 0
    incidents_open = db.query(func.count(Incident.id)).filter(Incident.status != "resolved").scalar() or 0
    alerts_total = db.query(func.count(Alert.id)).scalar() or 0
    alerts_open = db.query(func.count(Alert.id)).filter(Alert.status == "open").scalar() or 0
    zones_active = db.query(func.count(RestrictedZone.id)).filter(RestrictedZone.enabled == True).scalar() or 0  # noqa: E712
    detection_events = db.query(func.count(DetectionEvent.id)).scalar() or 0

    active = manager.active_count()
    model_ready = False
    try:
        from app.detection.engine import get_engine

        model_ready = get_engine().is_ready()
    except Exception:
        model_ready = False

    total_active = 0
    for cam_id in manager.cameras_with_active_pipelines():
        st = manager.state(cam_id)
        total_active += int(st.get("people_count", 0)) + int(st.get("vehicle_count", 0))

    return {
        "total_cameras": total_cameras,
        "online_cameras": online_cameras,
        "offline_cameras": offline_cameras,
        "active_pipelines": active,
        "people_detected": int(people_events),
        "vehicles_detected": int(vehicle_events),
        "incidents_open": incidents_open,
        "incidents_total": incidents_total,
        "alerts_open": alerts_open,
        "alerts_total": alerts_total,
        "zones_active": zones_active,
        "detection_events_total": detection_events,
        "fps_display": 0.0,
        "model_ready": model_ready,
        "active_detections_in_flight": total_active,
    }


def get_trend(db, days: int = 7) -> list[dict]:
    """Daily trend: label, people, vehicles, incidents."""
    now = datetime.utcnow()
    buckets: dict[str, dict] = {}
    for i in range(days - 1, -1, -1):
        d = now - timedelta(days=i)
        buckets[d.strftime("%Y-%m-%d")] = {"label": d.strftime("%b %d"), "people": 0, "vehicles": 0, "incidents": 0}

    for row in db.query(DetectionEvent).filter(DetectionEvent.timestamp >= now - timedelta(days=days)).all():
        key = row.timestamp.strftime("%Y-%m-%d")
        if key in buckets:
            if row.class_id == 0:
                buckets[key]["people"] += 1
            elif row.class_id in settings.vehicle_classes:
                buckets[key]["vehicles"] += 1

    for row in db.query(Incident).filter(Incident.detected_at >= now - timedelta(days=days)).all():
        key = row.detected_at.strftime("%Y-%m-%d")
        if key in buckets:
            buckets[key]["incidents"] += 1

    return list(buckets.values())


def get_distribution(db, days: int = 7) -> list[dict]:
    now = datetime.utcnow()
    rows = (
        db.query(Alert.category, func.count(Alert.id))
        .filter(Alert.created_at >= now - timedelta(days=days))
        .group_by(Alert.category)
        .all()
    )
    return [{"category": c, "count": int(n)} for c, n in rows]


def get_camera_stats(db, days: int = 7) -> list[dict]:
    now = datetime.utcnow()
    cameras = db.query(Camera).all()
    events = (
        db.query(DetectionEvent.camera_id, func.count(DetectionEvent.id))
        .filter(DetectionEvent.timestamp >= now - timedelta(days=days))
        .group_by(DetectionEvent.camera_id)
        .all()
    )
    alerts = (
        db.query(Alert.camera_id, func.count(Alert.id))
        .filter(Alert.created_at >= now - timedelta(days=days))
        .group_by(Alert.camera_id)
        .all()
    )
    evt = {cid: n for cid, n in events}
    alt = {cid: n for cid, n in alerts}
    out = []
    for cam in cameras:
        out.append({
            "camera_id": cam.id,
            "camera_name": cam.name,
            "status": cam.status,
            "events": int(evt.get(cam.id, 0)),
            "alerts": int(alt.get(cam.id, 0)),
        })
    out.sort(key=lambda x: x["events"] + x["alerts"], reverse=True)
    return out


def get_by_day(db, days: int = 7) -> list[dict]:
    """Alias used by the frontend for the 'weekly activity' chart."""
    return get_trend(db, days)
