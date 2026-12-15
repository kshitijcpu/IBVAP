"""Analytics endpoints — all data from real DB rows."""
from __future__ import annotations

from fastapi import APIRouter, Query

from app.core.database import SessionLocal
from app.analytics.service import (
    get_overview,
    get_trend,
    get_distribution,
    get_camera_stats,
    get_by_day,
)
from app.video.manager import manager

router = APIRouter(prefix="/api/analytics", tags=["analytics"])


@router.get("/overview")
def overview():
    db = SessionLocal()
    try:
        return get_overview(db, manager)
    finally:
        db.close()


@router.get("/trends")
def trends(days: int = Query(default=7, ge=1, le=30)):
    db = SessionLocal()
    try:
        trend = get_trend(db, days)
        distribution = get_distribution(db, days)
        camera_stats = get_camera_stats(db, days)
        return {
            "trend": trend,
            "distribution": distribution,
            "camera_stats": camera_stats,
            "by_day": get_by_day(db, days),
            "days": days,
        }
    finally:
        db.close()
