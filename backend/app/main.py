"""IBVAP FastAPI application entrypoint."""
from __future__ import annotations

import asyncio
import threading
import time
from contextlib import asynccontextmanager
from datetime import datetime

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import func

from app.core.config import settings
from app.core.database import SessionLocal, init_db, db_ping
from app.core.logging import get_logger
from app.core.security import hash_password
from app.models.db import Camera, User, utcnow
from app.video.manager import manager  # noqa: F401

logger = get_logger("ibvap.main")

_started_at = time.time()
_loop: asyncio.AbstractEventLoop | None = None
_loop_thread: threading.Thread | None = None


def get_event_loop() -> asyncio.AbstractEventLoop:
    """The event loop that websocket subscribers live on (uvicorn's loop).

    Captured during lifespan startup; falls back to a dedicated loop when the
    pipeline is invoked outside the async app context (rare).
    """
    global _loop
    if _loop is not None:
        return _loop
    _loop = asyncio.new_event_loop()
    def _run():
        asyncio.set_event_loop(_loop)
        _loop.run_forever()
    _loop_thread = threading.Thread(target=_run, daemon=True, name="ibvap-event-loop")
    _loop_thread.start()
    return _loop


def set_event_loop(loop: asyncio.AbstractEventLoop) -> None:
    """Record uvicorn's running loop so pipeline threads can broadcast onto it."""
    global _loop
    _loop = loop


def seed_defaults() -> None:
    """Create accounts only when credentials are supplied through environment variables."""
    db = SessionLocal()
    try:
        import os

        admin_username = os.environ.get("IBVAP_ADMIN_USERNAME")
        admin_password = os.environ.get("IBVAP_ADMIN_PASSWORD")
        admin_email = os.environ.get("IBVAP_ADMIN_EMAIL", "admin@ibvap.local")

        if admin_username and admin_password:
            existing = db.query(User).filter(User.username == admin_username).first()
            if existing is None:
                db.add(User(
                    username=admin_username,
                    email=admin_email,
                    role="admin",
                    password_hash=hash_password(admin_password),
                    created_at=utcnow(),
                    updated_at=utcnow(),
                ))
                db.commit()
                logger.info("Configured administrator account '%s'", admin_username)
            elif existing.role != "admin":
                existing.role = "admin"
                db.commit()

        viewer_username = os.environ.get("IBVAP_VIEWER_USERNAME")
        viewer_password = os.environ.get("IBVAP_VIEWER_PASSWORD")
        if viewer_username and viewer_password and db.query(User).filter(User.username == viewer_username).first() is None:
            db.add(User(
                username=viewer_username,
                email="viewer@ibvap.local",
                role="viewer",
                password_hash=hash_password(viewer_password),
                created_at=utcnow(),
                updated_at=utcnow(),
            ))
            db.commit()

        operator_username = os.environ.get("IBVAP_OPERATOR_USERNAME")
        operator_password = os.environ.get("IBVAP_OPERATOR_PASSWORD")
        if operator_username and operator_password and db.query(User).filter(User.username == operator_username).first() is None:
            db.add(User(
                username=operator_username,
                email="operator@ibvap.local",
                role="operator",
                password_hash=hash_password(operator_password),
                created_at=utcnow(),
                updated_at=utcnow(),
            ))
            db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    seed_defaults()
    set_event_loop(asyncio.get_running_loop())
    logger.info("IBVAP backend started")
    yield
    logger.info("IBVAP backend shutting down")


app = FastAPI(
    title="IBVAP API",
    description="Intelligent Border Video Analytics Platform",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from app.api import auth, cameras, videos, analysis, alerts, incidents, zones, analytics, system, reports, audit, ws, settings as settings_router, snapshots  # noqa: E402

app.include_router(auth.router)
app.include_router(cameras.router)
app.include_router(videos.router)
app.include_router(analysis.router)
app.include_router(alerts.router)
app.include_router(incidents.router)
app.include_router(zones.router)
app.include_router(analytics.router)
app.include_router(system.router)
app.include_router(reports.router)
app.include_router(audit.router)
app.include_router(settings_router.router)
app.include_router(ws.router)
app.include_router(snapshots.router)


@app.get("/api/health", tags=["system"])
def api_health():
    db = SessionLocal()
    try:
        cameras = db.query(func.count(Camera.id)).scalar() or 0
    finally:
        db.close()
    return {
        "status": "ok",
        "app": "IBVAP",
        "version": "0.1.0",
        "database": "ok" if db_ping() else "error",
        "cameras": cameras,
        "uptime_seconds": int(time.time() - _started_at),
        "timestamp": datetime.utcnow().isoformat() + "Z",
    }


@app.exception_handler(Exception)
async def unhandled_exception_handler(request, exc):  # noqa: ANN001
    logger.exception("unhandled error: %s", exc)
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host=settings.host, port=settings.port, reload=False)
