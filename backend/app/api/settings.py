"""App settings (admin-only) — small JSON-backed store."""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from app.core.config import settings, STORAGE_DIR
from app.api.deps import require_admin

router = APIRouter(prefix="/api/settings", tags=["settings"])

SETTINGS_FILE = STORAGE_DIR / "settings.json"

DEFAULT_SETTINGS = {
    "default_imgsz": 640,
    "default_stride": 2,
    "default_confidence": 0.25,
    "max_upload_mb": 500,
    "night_start_hour": 20,
    "night_end_hour": 6,
    "save_annotated_video": True,
    "max_active_pipelines": 2,
}


def _load() -> dict[str, Any]:
    try:
        if SETTINGS_FILE.exists():
            data = json.loads(SETTINGS_FILE.read_text())
            merged = dict(DEFAULT_SETTINGS)
            merged.update(data)
            return merged
    except Exception:
        pass
    return dict(DEFAULT_SETTINGS)


def _save(data: dict[str, Any]) -> None:
    SETTINGS_FILE.parent.mkdir(parents=True, exist_ok=True)
    SETTINGS_FILE.write_text(json.dumps(data, indent=2))


@router.get("")
def get_settings():
    s = _load()
    return {
        "settings": s,
        "model_info": {
            "model": settings.model_name,
            "weights_path": settings.model_path,
            "cpu_only": True,
            "detection_classes": list(settings.detection_class_names.values()),
        },
        "storage": {
            "upload_dir": str(settings.upload_dir),
            "snapshot_dir": str(settings.snapshot_dir),
            "annotated_dir": str(settings.annotated_dir),
            "sample_dir": str(settings.sample_dir),
            "max_upload_mb": s["max_upload_mb"],
        },
        "night_window": {"start_hour": s["night_start_hour"], "end_hour": s["night_end_hour"]},
    }


@router.put("")
def update_settings(body: dict, claims: dict = Depends(require_admin)):
    current = _load()
    for key in DEFAULT_SETTINGS:
        if key in body:
            current[key] = body[key]
    _save(current)
    try:
        from app.services.audit import log as audit_log

        audit_log(claims.get("sub", "admin"), "settings.update", "settings", None)
    except Exception:
        pass
    return {"message": "Settings saved", "settings": current}
