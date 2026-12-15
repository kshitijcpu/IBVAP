"""YOLO engine wrapper — loads weights once and runs detection/tracking.

CPU-first: the model runs on the CPU by default. Weights are downloaded on first
use (yolo11n.pt, ~5 MB). Nothing is fabricated: if inference fails or the model
is unavailable, `is_ready()` returns False and the API reports it honestly.
"""
from __future__ import annotations

import threading
from pathlib import Path
from typing import Any, Optional

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("ibvap.detection")

_weights_path = Path(settings.model_path)


class YoloEngine:
    _instance: Optional["YoloEngine"] = None
    _lock = threading.Lock()

    def __init__(self) -> None:
        self.model = None
        self.load_error: Optional[str] = None
        self._state = "uninitialized"
        self.load_lock = threading.Lock()

    @classmethod
    def get(cls) -> "YoloEngine":
        if cls._instance is None:
            with cls._lock:
                if cls._instance is None:
                    cls._instance = YoloEngine()
        return cls._instance

    def load(self) -> None:
        with self.load_lock:
            if self.model is not None or self._state == "failed":
                return
            self._state = "loading"
            try:
                from ultralytics import YOLO

                weights = str(_weights_path) if _weights_path.exists() else settings.model_name
                self.model = YOLO(weights)
                self._state = "ready"
                logger.info("YOLO engine loaded (weights=%s)", Path(weights).name)
            except Exception as exc:  # noqa: BLE001 - we surface the error honestly
                self._state = "failed"
                self.load_error = str(exc)
                logger.error("YOLO engine failed to load: %s", exc)

    def is_ready(self) -> bool:
        self.load()
        return self.model is not None and self._state == "ready"

    @property
    def state(self) -> str:
        self.load()
        return self._state

    def status_payload(self) -> dict[str, Any]:
        self.load()
        return {
            "state": self._state,
            "ready": self.is_ready(),
            "weights": Path(settings.model_name).name,
            "load_error": self.load_error,
        }

    def track_frame(
        self,
        frame,
        imgsz: int = 640,
        conf: float = 0.25,
        classes: Optional[list[int]] = None,
        persist: bool = True,
    ) -> Any:
        """Run YOLO + ByteTrack on one frame. Returns the first result object."""
        if self.model is None:
            self.load()
        if self.model is None:
            raise RuntimeError("YOLO engine is not ready")
        results = self.model.track(
            frame,
            persist=persist,
            imgsz=imgsz,
            conf=conf,
            classes=classes or settings.detection_classes,
            tracker="bytetrack.yaml",
            verbose=False,
        )
        return results[0] if results else None


def get_engine() -> YoloEngine:
    return YoloEngine.get()
