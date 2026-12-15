"""Restricted-zone management."""
from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.database import SessionLocal
from app.models.db import Camera, RestrictedZone
from app.models.schemas import ZoneCreate, ZoneUpdate, ZoneOut
from app.api.deps import require_write

router = APIRouter(prefix="/api/zones", tags=["zones"])


def _zone_to_dict(z: RestrictedZone) -> dict:
    return {
        "id": z.id,
        "camera_id": z.camera_id,
        "name": z.name,
        "points": z.points,
        "enabled": z.enabled,
        "created_at": z.created_at,
    }


@router.get("", response_model=list[ZoneOut])
def list_zones(camera_id: int = Query(...)):
    db = SessionLocal()
    try:
        rows = db.query(RestrictedZone).filter(RestrictedZone.camera_id == camera_id).order_by(RestrictedZone.created_at.desc()).all()
        return [_zone_to_dict(z) for z in rows]
    finally:
        db.close()


@router.post("", response_model=ZoneOut, status_code=201)
def create_zone(body: ZoneCreate, claims: dict = Depends(require_write)):
    db = SessionLocal()
    try:
        cam = db.get(Camera, body.camera_id)
        if cam is None:
            raise HTTPException(status_code=404, detail="Camera not found")
        pts = [[p.x, p.y] for p in body.points]
        # sanity: polygon must be valid (non-degenerate, >=3 points, not a line)
        if len(pts) < 3:
            raise HTTPException(status_code=400, detail="A restricted zone needs at least 3 points")
        area = 0.0
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            area += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1]
        area = abs(area) / 2.0
        if area < 0.0005:
            raise HTTPException(status_code=400, detail="Zone area is too small or degenerate")

        zone = RestrictedZone(
            camera_id=body.camera_id,
            name=body.name.strip(),
            points=pts,
            enabled=body.enabled,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow(),
        )
        db.add(zone)
        db.commit()
        db.refresh(zone)
        try:
            from app.services.audit import log as audit_log

            audit_log(claims.get("sub", "operator"), "zone.create", f"camera:{body.camera_id}", zone.name)
        except Exception:
            pass
        return _zone_to_dict(zone)
    finally:
        db.close()


@router.patch("/{zone_id}", response_model=ZoneOut)
def update_zone(zone_id: int, body: ZoneUpdate, claims: dict = Depends(require_write)):
    db = SessionLocal()
    try:
        zone = db.get(RestrictedZone, zone_id)
        if zone is None:
            raise HTTPException(status_code=404, detail="Zone not found")
        if body.name is not None:
            zone.name = body.name.strip() or zone.name
        if body.points is not None:
            if len(body.points) < 3:
                raise HTTPException(status_code=400, detail="A restricted zone needs at least 3 points")
            zone.points = [[p.x, p.y] for p in body.points]
        if body.enabled is not None:
            zone.enabled = body.enabled
        zone.updated_at = datetime.utcnow()
        db.commit()
        db.refresh(zone)
        return _zone_to_dict(zone)
    finally:
        db.close()


@router.delete("/{zone_id}", status_code=200)
def delete_zone(zone_id: int, claims: dict = Depends(require_write)):
    db = SessionLocal()
    try:
        zone = db.get(RestrictedZone, zone_id)
        if zone is None:
            raise HTTPException(status_code=404, detail="Zone not found")
        db.delete(zone)
        db.commit()
        return {"message": "Zone deleted", "id": zone_id}
    finally:
        db.close()
