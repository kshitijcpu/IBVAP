"""System health + status endpoints.

These report honest, real status — never fabricated hardware numbers.
"""
from __future__ import annotations

import time
from datetime import datetime

from fastapi import APIRouter
from sqlalchemy import func

from app.core.config import settings
from app.core.database import SessionLocal, db_ping
from app.models.db import Camera, RestrictedZone, DetectionEvent, Alert
from app.detection.engine import get_engine
from app.video.manager import manager

router = APIRouter(prefix="/api/system", tags=["system"])

_started_at = time.time()


@router.get("/health")
def health():
    """Overall health of the API + dependencies."""
    db = SessionLocal()
    try:
        cameras = db.query(func.count(Camera.id)).scalar() or 0
        cameras_online = db.query(func.count(Camera.id)).filter(Camera.status == "online").scalar() or 0
        zones = db.query(func.count(RestrictedZone.id)).scalar() or 0
        alerts = db.query(func.count(Alert.id)).scalar() or 0
        events = db.query(func.count(DetectionEvent.id)).scalar() or 0
    finally:
        db.close()

    try:
        import psutil

        cpu = psutil.cpu_percent(interval=0.2)
        mem = psutil.virtual_memory().percent
    except Exception:
        cpu = None
        mem = None

    engine_info = get_engine().status_payload()

    return {
        "api": "ok",
        "database": "ok" if db_ping() else "error",
        "model": engine_info["state"],
        "model_ready": engine_info["ready"],
        "model_load_error": engine_info.get("load_error"),
        "cpu_percent": cpu,
        "memory_percent": mem,
        "uptime_seconds": int(time.time() - _started_at),
        "cameras": {
            "total": cameras,
            "online": cameras_online,
            "processing": manager.active_count(),
        },
        "pipelines": {
            "active": manager.active_count(),
            "max": settings.max_active_pipelines,
        },
        "counts": {
            "zones": zones,
            "alerts": alerts,
            "detection_events": events,
        },
        "timestamp": datetime.utcnow().isoformat() + "Z",
    }


@router.get("/about")
def about():
    return {
        "app": "IBVAP",
        "version": "0.1.0",
        "title": "Intelligent Border Video Analytics Platform",
        "model": settings.model_name,
        "notes": [
            "CPU-first inference (YOLO11n + ByteTrack)",
            "RTSP streams and uploaded video are supported according to source configuration",
        ],
    }
