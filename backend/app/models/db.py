"""SQLAlchemy ORM models (single source of truth for the schema)."""
from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Integer,
    Numeric,
    String,
    Text,
    ForeignKey,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def utcnow() -> datetime:
    return datetime.utcnow()


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="viewer")  # admin|operator|viewer
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Camera(Base):
    __tablename__ = "cameras"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    location: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    stream_type: Mapped[str] = mapped_column(String(24), nullable=False, default="file")  # file|rtsp
    # RTSP URLs are stored but NEVER returned in API responses nor logged.
    rtsp_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    sample_source: Mapped[str | None] = mapped_column(String(255), nullable=True)  # e.g. 'sample_traffic'
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="offline")  # online|offline|unknown
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    video_files: Mapped[list["VideoFile"]] = relationship(
        back_populates="camera", cascade="all, delete-orphan", lazy="select"
    )
    zones: Mapped[list["RestrictedZone"]] = relationship(
        back_populates="camera", cascade="all, delete-orphan", lazy="select"
    )


class VideoFile(Base):
    __tablename__ = "video_files"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    camera_id: Mapped[int] = mapped_column(ForeignKey("cameras.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    stored_path: Mapped[str] = mapped_column(String(512), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    duration_sec: Mapped[float] = mapped_column(Numeric(10, 3), default=0, nullable=False)
    fps: Mapped[float] = mapped_column(Numeric(8, 3), default=0, nullable=False)
    width: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    height: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    frame_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="uploaded", nullable=False)
    # uploaded|available|processing|completed|failed
    analysis_run: Mapped[int] = mapped_column(Integer, default=0, nullable=False)  # how many times processed
    uploaded_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)

    camera: Mapped["Camera"] = relationship(back_populates="video_files")


class RestrictedZone(Base):
    __tablename__ = "restricted_zones"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    camera_id: Mapped[int] = mapped_column(ForeignKey("cameras.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    points: Mapped[list] = mapped_column(JSON, nullable=False)  # [x,y] normalized 0..1
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    camera: Mapped["Camera"] = relationship(back_populates="zones")


class DetectionEvent(Base):
    __tablename__ = "detection_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    camera_id: Mapped[int] = mapped_column(ForeignKey("cameras.id", ondelete="CASCADE"), index=True)
    video_file_id: Mapped[int | None] = mapped_column(ForeignKey("video_files.id", ondelete="SET NULL"), nullable=True)
    frame_number: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    timestamp: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, index=True)
    track_id: Mapped[int] = mapped_column(Integer, nullable=False, default=-1)
    class_id: Mapped[int] = mapped_column(Integer, nullable=False, default=-1)
    class_name: Mapped[str] = mapped_column(String(48), nullable=False, default="unknown")
    confidence: Mapped[float] = mapped_column(Numeric(5, 4), nullable=False, default=0)
    x: Mapped[float] = mapped_column(Numeric(6, 3), nullable=False, default=0)
    y: Mapped[float] = mapped_column(Numeric(6, 3), nullable=False, default=0)
    w: Mapped[float] = mapped_column(Numeric(6, 3), nullable=False, default=0)
    h: Mapped[float] = mapped_column(Numeric(6, 3), nullable=False, default=0)
    kind: Mapped[str] = mapped_column(String(24), default="detection", nullable=False)
    # detection | zone_intrusion | tracking_lost
    zone_id: Mapped[int | None] = mapped_column(ForeignKey("restricted_zones.id", ondelete="SET NULL"), nullable=True)


class Alert(Base):
    __tablename__ = "alerts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    camera_id: Mapped[int] = mapped_column(ForeignKey("cameras.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    # zone_entry | person_detected | vehicle_detected | night_movement | camera_disconnected
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="medium")
    # low | medium | high | critical
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="open")
    # open | acknowledged | resolved
    snapshot_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    event_time: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow, index=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    acknowledged_by: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    camera_id: Mapped[int] = mapped_column(ForeignKey("cameras.id", ondelete="CASCADE"), index=True)
    alert_id: Mapped[int | None] = mapped_column(ForeignKey("alerts.id", ondelete="SET NULL"), nullable=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    incident_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="open")
    # open | investigating | resolved | closed
    priority: Mapped[str] = mapped_column(String(16), nullable=False, default="medium")
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    snapshot_path: Mapped[str | None] = mapped_column(String(512), nullable=True)
    resolution_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    detected_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor: Mapped[str] = mapped_column(String(64), nullable=False, default="system")
    action: Mapped[str] = mapped_column(String(120), nullable=False)
    resource: Mapped[str | None] = mapped_column(String(120), nullable=True)
    details: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, nullable=False, index=True)
