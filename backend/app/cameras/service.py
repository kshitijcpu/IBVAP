"""Camera service — query/update helpers and credential masking.

RTSP stream URLs are never included in any API response. They are only used
server-side during a connection check.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from sqlalchemy import func, select

from app.core.logging import get_logger
from app.models.db import Camera, DetectionEvent, Alert, Incident, RestrictedZone, VideoFile, utcnow

logger = get_logger("ibvap.cameras")


def mask_stream(cam: Camera) -> str:
    """Masked stream descriptor that is safe to return to clients."""
    if cam.stream_type == "rtsp":
        return "rtsp://•••:•••@•••"
    if cam.stream_type == "file":
        return "uploaded-file"
    return cam.stream_type


def camera_to_dict(db, cam: Camera, active_pipelines: list[int], manager) -> dict:
    n_files = db.query(func.count(VideoFile.id)).filter(VideoFile.camera_id == cam.id).scalar() or 0
    n_alerts = db.query(func.count(Alert.id)).filter(Alert.camera_id == cam.id).scalar() or 0
    last_alert = db.query(Alert).filter(Alert.camera_id == cam.id).order_by(Alert.created_at.desc()).first()
    last_det = db.query(DetectionEvent).filter(DetectionEvent.camera_id == cam.id).order_by(DetectionEvent.timestamp.desc()).first()
    state = manager.state(cam.id)
    return {
        "id": cam.id,
        "name": cam.name,
        "location": cam.location,
        "stream_type": cam.stream_type,
        "sample_source": cam.sample_source,
        "status": cam.status,
        "description": cam.description,
        "ai_enabled": cam.ai_enabled,
        "created_at": cam.created_at,
        "updated_at": cam.updated_at,
        "video_count": n_files,
        "active_pipelines": 1 if cam.id in active_pipelines else 0,
        "latest_frame_at": last_det.timestamp if last_det else None,
        "last_seen_detections": state.get("detection_count", 0),
        "last_alert_at": last_alert.created_at if last_alert else None,
    }
