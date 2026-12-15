"""IBVAP core configuration.

All runtime settings are read from environment variables with sensible,
development-safe defaults. Nothing sensitive (RTSP credentials beyond what a
camera row holds) is ever logged.
"""
from __future__ import annotations

import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]            # backend/
APP_DIR = Path(__file__).resolve().parents[1]            # backend/app/
STORAGE_DIR = BASE_DIR / "storage"
UPLOAD_DIR = STORAGE_DIR / "uploads"
SNAPSHOT_DIR = STORAGE_DIR / "snapshots"
SAMPLE_DIR = STORAGE_DIR / "samples"
ANNOTATED_DIR = STORAGE_DIR / "annotated"
MODELS_DIR = APP_DIR / "models"

for d in (STORAGE_DIR, UPLOAD_DIR, SNAPSHOT_DIR, SAMPLE_DIR, ANNOTATED_DIR, MODELS_DIR):
    d.mkdir(parents=True, exist_ok=True)


def _get_env(name: str, default: str) -> str:
    return os.environ.get(name, default)


class Settings:
    """Resolved application settings (read once, mutable defaults in memory)."""

    def __init__(self) -> None:
        self.app_name = "IBVAP"
        self.app_title = "Intelligent Border Video Analytics Platform"
        self.app_version = "0.1.0"

        self.host = _get_env("IBVAP_HOST", "0.0.0.0")
        self.port = int(_get_env("IBVAP_PORT", "8000"))

        self.database_url = _get_env("IBVAP_DATABASE_URL", f"sqlite:///{STORAGE_DIR / 'ibvap.db'}")

        # Security
        self.jwt_secret = _get_env("IBVAP_SECRET", secrets.token_urlsafe(48))
        self.token_ttl_hours = int(_get_env("IBVAP_TOKEN_TTL_HOURS", "12"))
        self.allow_origins = _get_env(
            "IBVAP_ALLOW_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")

        # Uploads
        self.max_upload_mb = int(_get_env("IBVAP_MAX_UPLOAD_MB", "500"))
        self.allowed_extensions = {".mp4", ".avi", ".mov", ".mkv", ".webm"}

        # AI / detection
        self.model_name = _get_env("IBVAP_MODEL", "yolo11n.pt")
        self.default_imgsz = int(_get_env("IBVAP_IMG_SIZE", "640"))
        self.default_conf = float(_get_env("IBVAP_CONFIDENCE", "0.25"))
        self.default_stride = int(_get_env("IBVAP_FRAME_STRIDE", "2"))  # process every Nth source frame
        self.detection_classes = [
            0,  # person
            2,  # car
            3,  # motorcycle
            5,  # bus
            7,  # truck
            1,  # bicycle
        ]
        self.detection_class_names = {
            0: "person",
            2: "car",
            3: "motorcycle",
            5: "bus",
            7: "truck",
            1: "bicycle",
        }
        self.vehicle_classes = {2, 3, 5, 7}
        self.max_active_pipelines = int(_get_env("IBVAP_MAX_PIPELINES", "2"))
        self.save_annotated_video = _get_env("IBVAP_SAVE_ANNOTATED", "1") == "1"
        self.max_annotated_frames = int(_get_env("IBVAP_MAX_ANNOTATED_FRAMES", "1500"))

        # RTSP preview behaviour
        self.rtsp_connect_timeout = int(_get_env("IBVAP_RTSP_TIMEOUT", "8"))

        # Night-movement window (local time hours of day)
        self.night_start_hour = int(_get_env("IBVAP_NIGHT_START", "20"))
        self.night_end_hour = int(_get_env("IBVAP_NIGHT_END", "6"))

        self.model_path = str(MODELS_DIR / self.model_name)

        # expose directory handles on the object
        self.storage_dir = STORAGE_DIR
        self.upload_dir = UPLOAD_DIR
        self.snapshot_dir = SNAPSHOT_DIR
        self.sample_dir = SAMPLE_DIR
        self.annotated_dir = ANNOTATED_DIR
        self.models_dir = MODELS_DIR


settings = Settings()
