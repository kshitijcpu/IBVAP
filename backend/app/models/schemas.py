"""Pydantic request/response schemas.

SECURITY: raw camera stream URLs are deliberately excluded from every API
response. They are stored in the database but only ever used server-side.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, Field, field_validator


# ---------- auth ----------
class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class LoginResponse(BaseModel):
    token: str
    role: str
    username: str
    email: Optional[str] = None


class MeResponse(BaseModel):
    id: int
    username: str
    email: Optional[str] = None
    role: str
    created_at: datetime
    last_login_at: Optional[datetime] = None


# ---------- cameras ----------
class CameraCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    location: str = Field(default="", max_length=255)
    stream_type: str = Field(default="file")  # file | rtsp
    rtsp_url: Optional[str] = Field(default=None, max_length=512)
    sample_source: Optional[str] = Field(default=None, max_length=255)
    description: Optional[str] = Field(default=None, max_length=2000)
    ai_enabled: bool = True

    @field_validator("stream_type")
    @classmethod
    def _check_type(cls, v):
        v = (v or "file").lower().strip()
        if v not in {"file", "rtsp"}:
            raise ValueError("stream_type must be 'file' or 'rtsp'")
        return v


class CameraUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=120)
    location: Optional[str] = Field(default=None, max_length=255)
    description: Optional[str] = Field(default=None, max_length=2000)
    rtsp_url: Optional[str] = Field(default=None, max_length=512)
    ai_enabled: Optional[bool] = None
    status: Optional[str] = Field(default=None, max_length=24)


class CameraOut(BaseModel):
    id: int
    name: str
    location: str
    stream_type: str
    sample_source: Optional[str] = None
    status: str
    description: Optional[str] = None
    ai_enabled: bool
    created_at: datetime
    updated_at: datetime
    video_count: int = 0
    active_pipelines: int = 0
    latest_frame_at: Optional[datetime] = None
    last_seen_detections: int = 0


class CameraPreviewOut(CameraOut):
    latest_frame_id: Optional[int] = None


# ---------- video files ----------
class VideoFileOut(BaseModel):
    id: int
    camera_id: int
    filename: str
    size_bytes: int
    duration_sec: float
    fps: float
    width: int
    height: int
    frame_count: int
    status: str
    analysis_run: int
    created_at: datetime


# ---------- analysis ----------
class AnalysisStartRequest(BaseModel):
    camera_id: int
    video_file_id: Optional[int] = None
    imgsz: int = Field(default=640, ge=160, le=1280)
    stride: int = Field(default=2, ge=1, le=30)
    confidence: float = Field(default=0.25, ge=0.05, le=0.95)
    save_video: bool = True


class AnalysisStopRequest(BaseModel):
    camera_id: int


class AnalysisStatusOut(BaseModel):
    running: bool
    camera_id: int
    state: str = "idle"  # idle|starting|running|completed|stopped|error|done
    progress: float = 0.0
    frame_idx: int = 0
    total_frames: int = 0
    fps: float = 0.0
    fps_display: float = 0.0
    people_count: int = 0
    vehicle_count: int = 0
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    error: Optional[str] = None
    zones_armed: int = 0
    detection_count: int = 0
    intrusion_count: int = 0


# ---------- zones ----------
class ZonePoint(BaseModel):
    x: float = Field(ge=0.0, le=1.0)
    y: float = Field(ge=0.0, le=1.0)


class ZoneCreate(BaseModel):
    camera_id: int
    name: str = Field(min_length=1, max_length=120)
    points: list[ZonePoint] = Field(min_length=3, max_length=16)
    enabled: bool = True

    @field_validator("points", mode="before")
    @classmethod
    def _coerce_points(cls, v):
        # accept both [x, y] pairs and {x, y} dicts
        out = []
        for p in v or []:
            if isinstance(p, (list, tuple)) and len(p) == 2:
                out.append({"x": p[0], "y": p[1]})
            else:
                out.append(p)
        return out


class ZoneUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=120)
    points: Optional[list[ZonePoint]] = Field(default=None, min_length=3, max_length=16)
    enabled: Optional[bool] = None

    @field_validator("points", mode="before")
    @classmethod
    def _coerce_points(cls, v):
        if v is None:
            return v
        out = []
        for p in v:
            if isinstance(p, (list, tuple)) and len(p) == 2:
                out.append({"x": p[0], "y": p[1]})
            else:
                out.append(p)
        return out


class ZoneOut(BaseModel):
    id: int
    camera_id: int
    name: str
    points: list[list[float]]
    enabled: bool
    created_at: datetime


# ---------- alerts ----------
class AlertOut(BaseModel):
    id: int
    camera_id: int
    camera_name: Optional[str] = None
    category: str
    severity: str
    title: str
    description: Optional[str]
    status: str
    snapshot_path: Optional[str] = None
    event_time: datetime
    acknowledged_at: Optional[datetime] = None
    resolved_at: Optional[datetime] = None
    acknowledged_by: Optional[str] = None
    created_at: datetime


class AlertUpdate(BaseModel):
    status: Optional[str] = Field(default=None)
    note: Optional[str] = Field(default=None, max_length=2000)


# ---------- incidents ----------
class IncidentOut(BaseModel):
    id: int
    camera_id: int
    camera_name: Optional[str] = None
    alert_id: Optional[int] = None
    title: str
    incident_type: str
    status: str
    priority: str
    description: Optional[str]
    snapshot_path: Optional[str] = None
    resolution_notes: Optional[str] = None
    detected_at: datetime
    created_at: datetime
    resolved_at: Optional[datetime] = None


class IncidentUpdate(BaseModel):
    status: Optional[str] = Field(default=None)
    priority: Optional[str] = Field(default=None)
    resolution_notes: Optional[str] = Field(default=None, max_length=4000)


# ---------- analytics ----------
class OverviewOut(BaseModel):
    total_cameras: int
    online_cameras: int
    offline_cameras: int
    active_pipelines: int
    people_detected: int
    vehicles_detected: int
    incidents_open: int
    incidents_total: int
    alerts_open: int
    alerts_total: int
    zones_active: int
    detection_events_total: int
    fps_display: float
    model_ready: bool


class TrendBucket(BaseModel):
    label: str
    people: int
    vehicles: int
    incidents: int


class CategoryCount(BaseModel):
    category: str
    count: int


class CameraStat(BaseModel):
    camera_id: int
    camera_name: str
    status: str
    events: int
    alerts: int


class AnalyticsOut(BaseModel):
    trend: list[TrendBucket]
    distribution: list[CategoryCount]
    camera_stats: list[CameraStat]
    by_day: list[TrendBucket]


# ---------- system ----------
class HealthOut(BaseModel):
    api: str
    database: str
    model: str
    cpu_percent: Optional[float]
    memory_percent: Optional[float]
    uptime_seconds: float
    cameras: dict
    pipelines: dict
    timestamp: datetime


# ---------- reports ----------
class ReportOut(BaseModel):
    generated_at: datetime
    period_days: int
    summary: dict[str, Any]
    events: list[dict]


# ---------- misc ----------
class MessageOut(BaseModel):
    message: str


class AuditOut(BaseModel):
    id: int
    actor: str
    action: str
    resource: Optional[str]
    details: Optional[str]
    created_at: datetime
