"""Video upload + sample footage seeding."""
from __future__ import annotations

import os
import shutil
from datetime import datetime
from pathlib import Path
from typing import Optional

import cv2
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import func

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.logging import get_logger
from app.models.db import Camera, VideoFile, utcnow
from app.models.schemas import VideoFileOut
from app.api.deps import require_write

logger = get_logger("ibvap.videos")
router = APIRouter(prefix="/api/videos", tags=["videos"])


def _inspect(path: str) -> dict:
    cap = cv2.VideoCapture(path)
    try:
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        duration = total / fps if fps > 0 else 0.0
        return {"frame_count": total, "fps": fps, "width": w, "height": h, "duration_sec": duration}
    finally:
        cap.release()


def _create_video_record(db, cam_id: int, filename: str, stored_path: str, size_bytes: int, uploaded_by: str) -> VideoFile:
    meta = _inspect(stored_path)
    vf = VideoFile(
        camera_id=cam_id,
        filename=filename,
        stored_path=stored_path,
        size_bytes=size_bytes,
        duration_sec=meta["duration_sec"],
        fps=meta["fps"],
        width=meta["width"],
        height=meta["height"],
        frame_count=meta["frame_count"],
        status="uploaded",
        uploaded_by=uploaded_by,
        created_at=utcnow(),
    )
    db.add(vf)
    db.commit()
    db.refresh(vf)
    return vf


@router.post("/upload", response_model=VideoFileOut, status_code=201)
async def upload_video(
    file: UploadFile = File(...),
    camera_id: int = Form(...),
    claims: dict = Depends(require_write),
):
    db = SessionLocal()
    try:
        cam = db.get(Camera, camera_id)
        if cam is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        if cam.stream_type != "file":
            raise HTTPException(status_code=400, detail="Uploads attach to file-type cameras only")

        filename = Path(file.filename or "video.mp4").name
        ext = Path(filename).suffix.lower()
        if ext not in settings.allowed_extensions:
            raise HTTPException(status_code=400, detail=f"Unsupported file type: {ext}. Allowed: {sorted(settings.allowed_extensions)}")

        max_bytes = settings.max_upload_mb * 1024 * 1024
        data = await file.read()
        if len(data) > max_bytes:
            raise HTTPException(status_code=413, detail=f"File too large (max {settings.max_upload_mb} MB)")
        if len(data) < 1024:
            raise HTTPException(status_code=400, detail="File appears empty or corrupt")

        stored_name = f"cam{camera_id}_{datetime.utcnow().strftime('%Y%m%dT%H%M%S%f')}_{Path(filename).name}"
        stored_path = settings.upload_dir / stored_name
        with open(stored_path, "wb") as fh:
            fh.write(data)

        try:
            meta = _inspect(str(stored_path))
            if meta["frame_count"] <= 0:
                raise ValueError("could not read frames")
        except Exception as exc:
            try:
                stored_path.unlink(missing_ok=True)
            except Exception:
                pass
            raise HTTPException(status_code=400, detail="Could not decode video file. Please upload a valid MP4/AVI/MOV/MKV.")

        uploaded_by = claims.get("role", "operator")
        vf = _create_video_record(db, cam.id, filename, str(stored_path), len(data), uploaded_by)
        cam.status = "online"
        cam.updated_at = utcnow()
        db.commit()
        try:
            from app.services.audit import log as audit_log

            audit_log("operator", "video.upload", f"camera:{cam.id}", filename)
        except Exception:
            pass
        return vf
    finally:
        db.close()


@router.post("/sample", response_model=VideoFileOut, status_code=201)
def seed_sample(
    name: str = Form("Sample CCTV — Highway Overpass"),
    location: str = Form("Test Highway Overpass"),
    claims: dict = Depends(require_write),
):
    """Create a file camera backed by the bundled sample footage.

    The bundled reference clip is authorized test footage.
    Returns the created camera-backed VideoFile.
    """
    db = SessionLocal()
    try:
        sample = settings.sample_dir / "sample_traffic_demo.mp4"
        if not sample.exists():
            sample = settings.sample_dir / "sample_traffic.mp4"
        if not sample.exists():
            raise HTTPException(status_code=500, detail="Reference footage missing. Place the footage in storage/samples/.")

        cam = db.query(Camera).filter(Camera.sample_source == "sample_traffic").first()
        if cam is None:
            cam = Camera(
                name=name.strip() or "Sample CCTV — Highway Overpass",
                location=(location or "").strip() or "Test Highway Overpass",
                stream_type="file",
                sample_source="sample_traffic",
                status="online",
                description="Bundled authorized reference footage.",
                ai_enabled=True,
                created_at=utcnow(),
                updated_at=utcnow(),
            )
            db.add(cam)
            db.commit()
            db.refresh(cam)

        stored_name = f"cam{cam.id}_sample_{datetime.utcnow().strftime('%Y%m%dT%H%M%S')}.mp4"
        stored_path = settings.upload_dir / stored_name
        shutil.copyfile(sample, stored_path)
        size = stored_path.stat().st_size
        vf = _create_video_record(db, cam.id, Path(sample).name, str(stored_path), size, "system")
        return vf
    finally:
        db.close()
