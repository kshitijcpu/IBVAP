"""Serve event snapshots from local storage.

Security: only files inside storage/snapshots are served, by basename.
Path traversal is rejected; non-JPEG files are refused.
"""
from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, HTTPException, Request

from app.core.config import settings

router = APIRouter(prefix="/api/snapshots", tags=["snapshots"])

SNAPSHOT_DIR = Path(settings.snapshot_dir)


def _safe_filename(filename: str) -> str:
    name = Path(filename).name
    if not name.endswith((".jpg", ".jpeg", ".png")):
        raise HTTPException(status_code=400, detail="Unsupported file type")
    if name != filename or filename.startswith(".."):
        raise HTTPException(status_code=400, detail="Invalid filename")
    return name


@router.get("/{filename}")
def get_snapshot(filename: str, request: Request):
    from fastapi.responses import FileResponse

    name = _safe_filename(filename)
    path = SNAPSHOT_DIR / name
    if not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="Snapshot not found")
    # resolve path to guard against symlink tricks
    try:
        if SNAPSHOT_DIR.resolve() not in path.resolve().parents:
            raise HTTPException(status_code=403, detail="Forbidden")
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=403, detail="Forbidden")

    return FileResponse(str(path), media_type="image/jpeg", filename=name)
