"""Camera management: CRUD + frame preview + RTSP status check."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel
from sqlalchemy import func

from app.core.database import SessionLocal
from app.core.logging import get_logger
from app.models.db import Camera, VideoFile, utcnow
from app.models.schemas import (
    CameraCreate,
    CameraUpdate,
    CameraOut,
    VideoFileOut,
)
from app.video.manager import manager
from app.cameras.service import camera_to_dict
from app.api.deps import require_write

logger = get_logger("ibvap.cameras")
router = APIRouter(prefix="/api/cameras", tags=["cameras"])


def _active_ids() -> list[int]:
    return manager.cameras_with_active_pipelines()


def _camera_with_state(db, cam: Camera):
    return camera_to_dict(db, cam, _active_ids(), manager)


@router.get("", response_model=list[CameraOut])
def list_cameras(status: Optional[str] = Query(default=None)):
    db = SessionLocal()
    try:
        q = db.query(Camera)
        if status:
            q = q.filter(Camera.status == status)
        cams = q.order_by(Camera.created_at.desc()).all()
        out = []
        for cam in cams:
            out.append(_camera_with_state(db, cam))
        return out
    finally:
        db.close()


@router.post("", response_model=CameraOut, status_code=201)
def create_camera(body: CameraCreate, claims: dict = Depends(require_write)):
    db = SessionLocal()
    try:
        cam = Camera(
            name=body.name.strip(),
            location=(body.location or "").strip(),
            stream_type=body.stream_type,
            rtsp_url=(body.rtsp_url or "").strip() or None,
            sample_source=(body.sample_source or "").strip() or None,
            description=(body.description or "").strip() or None,
            ai_enabled=body.ai_enabled,
            status="unknown",
            created_at=utcnow(),
            updated_at=utcnow(),
        )
        db.add(cam)
        db.commit()
        db.refresh(cam)
        try:
            from app.services.audit import log as audit_log

            audit_log(claims.get("role", "operator"), "camera.create", f"camera:{cam.id}", cam.name)
        except Exception:
            pass
        return _camera_with_state(db, cam)
    finally:
        db.close()


@router.get("/{camera_id}", response_model=CameraOut)
def get_camera(camera_id: int):
    db = SessionLocal()
    try:
        cam = db.get(Camera, camera_id)
        if cam is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        return _camera_with_state(db, cam)
    finally:
        db.close()


@router.patch("/{camera_id}", response_model=CameraOut)
def update_camera(camera_id: int, body: CameraUpdate, claims: dict = Depends(require_write)):
    db = SessionLocal()
    try:
        cam = db.get(Camera, camera_id)
        if cam is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        if body.name is not None:
            cam.name = body.name.strip() or cam.name
        if body.location is not None:
            cam.location = body.location.strip()
        if body.description is not None:
            cam.description = body.description
        if body.rtsp_url is not None and body.rtsp_url.strip():
            cam.rtsp_url = body.rtsp_url.strip()
        if body.ai_enabled is not None:
            cam.ai_enabled = body.ai_enabled
        if body.status is not None and body.status in {"online", "offline", "unknown"}:
            cam.status = body.status
        cam.updated_at = utcnow()
        db.commit()
        db.refresh(cam)
        return _camera_with_state(db, cam)
    finally:
        db.close()


@router.delete("/{camera_id}", status_code=200)
def delete_camera(camera_id: int, claims: dict = Depends(require_write)):
    db = SessionLocal()
    try:
        cam = db.get(Camera, camera_id)
        if cam is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        # stop any active pipeline for this camera
        manager.stop(camera_id)
        db.delete(cam)
        db.commit()
        try:
            from app.services.audit import log as audit_log

            audit_log(claims.get("role", "operator"), "camera.delete", f"camera:{camera_id}", cam.name)
        except Exception:
            pass
        return {"message": "Camera deleted", "id": camera_id}
    finally:
        db.close()


@router.post("/{camera_id}/connect")
def connect_camera(camera_id: int, claims: dict = Depends(require_write)):
    """Connect/disconnect a camera.

    For RTSP cameras we attempt a bounded connect check (no fake success).
    For file cameras we mark the camera online (its videos are ready).
    """
    db = SessionLocal()
    try:
        cam = db.get(Camera, camera_id)
        if cam is None:
            raise HTTPException(status_code=404, detail="Camera not found")

        if cam.stream_type == "rtsp":
            if not cam.rtsp_url:
                raise HTTPException(status_code=400, detail="RTSP URL not configured")
            ok, reason = _check_rtsp(cam.rtsp_url)
            cam.status = "online" if ok else "offline"
            cam.updated_at = utcnow()
            db.commit()
            return {
                "id": cam.id,
                "status": cam.status,
                "message": "Connected" if ok else "Connection failed",
                "detail": reason,
            }

        # file camera: mark online if it has at least one video
        count = db.query(func.count(VideoFile.id)).filter(VideoFile.camera_id == cam.id).scalar() or 0
        cam.status = "online" if count > 0 else "offline"
        cam.updated_at = utcnow()
        db.commit()
        return {"id": cam.id, "status": cam.status, "message": "Camera marked", "detail": None}
    finally:
        db.close()


@router.post("/{camera_id}/disconnect")
def disconnect_camera(camera_id: int, claims: dict = Depends(require_write)):
    db = SessionLocal()
    try:
        cam = db.get(Camera, camera_id)
        if cam is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        manager.stop(camera_id)
        cam.status = "offline"
        cam.updated_at = utcnow()
        db.commit()
        try:
            from app.services.audit import log as audit_log

            audit_log(claims.get("role", "operator"), "camera.disconnect", f"camera:{camera_id}", cam.name)
        except Exception:
            pass
        return {"id": cam.id, "status": cam.status, "message": "Camera disconnected"}
    finally:
        db.close()


def _check_rtsp(url: str) -> tuple[bool, str]:
    """Bounded connection check. Never logs the URL."""
    try:
        import cv2
        import threading

        result = {"ok": False, "reason": "timeout"}

        def _open():
            cap = None
            try:
                cap = cv2.VideoCapture(url, cv2.CAP_FFMPEG)
                opened = cap.isOpened()
                result["ok"] = bool(opened)
                result["reason"] = "stream opened" if opened else "stream did not open"
            except Exception as exc:  # noqa: BLE001
                result["ok"] = False
                result["reason"] = f"connection error: {exc.__class__.__name__}"
            finally:
                try:
                    if cap is not None:
                        cap.release()
                except Exception:
                    pass

        t = threading.Thread(target=_open, daemon=True)
        t.start()
        t.join(timeout=10)
        if t.is_alive():
            return False, "connection timed out"
        if result["ok"]:
            return True, "stream opened"
        return False, result["reason"]
    except Exception as exc:  # noqa: BLE001
        return False, f"connection error: {exc.__class__.__name__}"


# ---------- preview ----------
@router.get("/{camera_id}/frame")
def camera_frame(camera_id: int):
    """Latest annotated frame (JPEG) produced by any run for this camera."""
    db = SessionLocal()
    try:
        cam_row = db.get(Camera, camera_id)
        if cam_row is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        jpeg = manager.get_last_frame(camera_id)
        if not jpeg:
            raise HTTPException(status_code=404, detail="No frames yet. Start analysis to generate frames.")
        return StreamingResponse(iter([jpeg]), media_type="image/jpeg", headers={"Cache-Control": "no-store"})
    finally:
        db.close()


# ---------- video list ----------
@router.get("/{camera_id}/videos", response_model=list[VideoFileOut])
def list_videos(camera_id: int):
    db = SessionLocal()
    try:
        cam = db.get(Camera, camera_id)
        if cam is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        vids = db.query(VideoFile).filter(VideoFile.camera_id == camera_id).order_by(VideoFile.created_at.desc()).all()
        return vids
    finally:
        db.close()
