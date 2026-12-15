"""Pipeline manager — tracks active runs and serves state to the API."""
from __future__ import annotations

import threading
from datetime import datetime, timedelta
from typing import Optional

from app.core.logging import get_logger
from app.models.db import utcnow
from app.video.pipeline import PipelineRun, start_pipeline

logger = get_logger("ibvap.manager")


class PipelineManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._runs: dict[int, PipelineRun] = {}  # camera_id -> run
        self.history: dict[int, list[dict]] = {}  # camera_id -> recent runs (capped)
        self._last_frames: dict[int, bytes] = {}  # camera_id -> latest annotated JPEG

    def set_last_frame(self, camera_id: int, jpeg: bytes) -> None:
        with self._lock:
            self._last_frames[camera_id] = jpeg

    def get_last_frame(self, camera_id: int) -> Optional[bytes]:
        with self._lock:
            return self._last_frames.get(camera_id)

    # ----- lifecycle -----
    def start(self, camera_id: int, video_file_id: Optional[int], opts: dict) -> PipelineRun:
        with self._lock:
            existing = self._runs.get(camera_id)
            if existing and existing.state in ("starting", "running"):
                raise ValueError("Analysis is already running for this camera")
            run = start_pipeline(camera_id, video_file_id, opts, self)
            self._runs[camera_id] = run
            return run

    def stop(self, camera_id: int) -> bool:
        with self._lock:
            run = self._runs.get(camera_id)
            if run and run.state in ("starting", "running"):
                run.request_stop()
                return True
            return False

    def finish(self, run: PipelineRun) -> None:
        with self._lock:
            snap = run.snapshot_state()
            self._runs.pop(run.camera_id, None)
            self.history.setdefault(run.camera_id, []).append(
                {
                    "camera_id": run.camera_id,
                    "state": run.state,
                    "progress": run.progress,
                    "frame_idx": run.frame_idx,
                    "total_frames": run.total_frames,
                    "people_count": run.people_count,
                    "vehicle_count": run.vehicle_count,
                    "detection_count": run.detection_count,
                    "intrusion_count": run.intrusion_count,
                    "zones_armed": run.zones_armed,
                    "fps": run.fps,
                    "completed_at": run.completed_at.isoformat() if run.completed_at else None,
                    "error": run.error,
                }
            )
            if len(self.history[run.camera_id]) > 5:
                self.history[run.camera_id] = self.history[run.camera_id][-5:]

    # ----- queries -----
    def get(self, camera_id: int) -> Optional[PipelineRun]:
        with self._lock:
            return self._runs.get(camera_id)

    def state(self, camera_id: int) -> dict:
        with self._lock:
            run = self._runs.get(camera_id)
            if run is None:
                hist = self.history.get(camera_id) or []
                last = hist[-1] if hist else None
                if last:
                    state = dict(last)
                    state.update({"running": False, "camera_id": camera_id, "fps": 0.0})
                    return state
                return {
                    "running": False,
                    "camera_id": camera_id,
                    "state": "idle",
                    "progress": 0.0,
                    "frame_idx": 0,
                    "total_frames": 0,
                    "people_count": 0,
                    "vehicle_count": 0,
                    "detection_count": 0,
                    "intrusion_count": 0,
                    "zones_armed": 0,
                    "fps": 0.0,
                    "error": None,
                    "started_at": None,
                    "completed_at": None,
                }
            return run.snapshot_state()

    def active_count(self) -> int:
        with self._lock:
            return len(self._runs)

    def cameras_with_active_pipelines(self) -> list[int]:
        with self._lock:
            return list(self._runs.keys())

    def any_active_frame_recent(self) -> bool:
        with self._lock:
            return len(self._runs) > 0


manager = PipelineManager()
