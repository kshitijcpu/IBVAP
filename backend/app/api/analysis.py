"""Analysis lifecycle: start/stop/status."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.core.database import SessionLocal
from app.core.logging import get_logger
from app.models.db import Camera, VideoFile
from app.models.schemas import AnalysisStartRequest, AnalysisStopRequest, AnalysisStatusOut
from app.video.manager import manager
from app.api.deps import require_write

logger = get_logger("ibvap.analysis")
router = APIRouter(prefix="/api/analysis", tags=["analysis"])


@router.post("/start")
def start_analysis(body: AnalysisStartRequest, claims: dict = Depends(require_write)):
    db = SessionLocal()
    try:
        cam = db.get(Camera, body.camera_id)
        if cam is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        if not cam.ai_enabled:
            raise HTTPException(status_code=400, detail="AI is disabled for this camera")
    finally:
        db.close()

    opts = {
        "imgsz": body.imgsz,
        "stride": body.stride,
        "confidence": body.confidence,
        "save_video": body.save_video,
    }
    try:
        run = manager.start(body.camera_id, body.video_file_id, opts)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    try:
        from app.services.audit import log as audit_log

        audit_log(claims.get("role", "operator"), "analysis.start", f"camera:{body.camera_id}", None)
    except Exception:
        pass
    return {"message": "Analysis started", "camera_id": body.camera_id, "state": run.state}


@router.post("/stop")
def stop_analysis(body: AnalysisStopRequest, claims: dict = Depends(require_write)):
    ok = manager.stop(body.camera_id)
    return {
        "message": "Stop requested" if ok else "No active analysis to stop",
        "camera_id": body.camera_id,
        "stopped": ok,
    }


@router.get("/status/{camera_id}", response_model=AnalysisStatusOut)
def analysis_status(camera_id: int):
    db = SessionLocal()
    try:
        cam = db.get(Camera, camera_id)
        if cam is None:
            raise HTTPException(status_code=404, detail="Camera not found")
    finally:
        db.close()
    st = manager.state(camera_id)
    st["running"] = st.get("state") in ("starting", "running")
    st["camera_id"] = camera_id
    return st
