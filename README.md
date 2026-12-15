# IBVAP — Intelligent Border Video Analytics Platform

IBVAP turns ordinary CCTV cameras into AI-powered monitoring systems. It runs
computer-vision inference on camera footage — no expensive smart cameras
required. It detects people and vehicles, tracks them across frames, watches
for objects entering user-drawn restricted zones, fires intrusion alerts and
incidents, and streams live annotated video to a command-center dashboard.

> Process only authorized or synthetic footage. Verify camera, detection, and
> alert workflows before operational use.

---

## Architecture

```
┌────────────────────────────┐       ┌──────────────────────────────┐
│   Frontend (React/TS)      │       │   Backend (FastAPI)          │
│   Vite + Tailwind          │       │   uvicorn :8000              │
│   Port 5173                │  HTTP │   REST + WebSockets          │
│   ┌──────────────────────┐ │ ────► │   ┌────────────────────────┐ │
│   │ Overview / Cameras   │ │ ◄──── │   │ Detection (YOLO11n)    │ │
│   │ Live Monitoring      │ │  WS   │   │ Tracking (ByteTrack)   │ │
│   │ AI Analytics         │ │ ◄──── │   │ Video pipeline (OpenCV)│ │
│   │ Alerts / Incidents   │ │       │   │ Zones (intrusion)      │ │
│   │ Reports / Health     │ │       │   │ Alerts / Incidents /   │ │
│   └──────────────────────┘ │       │   │ Analytics / DB (SQLite)│ │
│                            │       │   └────────────────────────┘ │
└────────────────────────────┘       └──────────────────────────────┘
        (Vite proxy /api + /ws ─────────► 127.0.0.1:8000)
```

- **Frontend** — `frontend/` — 9 pages, dark navy command-center UI
- **Backend** — `backend/` — FastAPI, SQLite (PostgreSQL-ready), YOLO11n, ByteTrack
- One process pair, one command each. CPU-first: everything runs on CPU.

## Features

| Area | What it does |
|---|---|
| **Overview** | Live stat cards, detection activity chart, camera availability, recent incidents, system health tiles, activity timeline |
| **Camera Management** | Add/edit/delete cameras, RTSP and uploaded-video sources, status (connect/disconnect), live preview, sample footage seeding, MP4 upload for testing |
| **Live Monitoring** | Authenticated WebSocket binary-JPEG stream (annotated frames with boxes/IDs/confidence), fullscreen view, connectivity/processing metrics, inference settings, live event feed, virtual-zone editor |
| **AI Analytics** | Recharts trends: people/vehicles per day, incident frequency, category distribution, per-camera stats, posture snapshot |
| **Intrusion Alerts** | Restricted-zone entries, person/vehicle/night-movement/camera-disconnect categories, severity, status workflow (open → acknowledged → resolved), search/filter |
| **Incident Management** | Persistent incidents from intrusions, status workflow (open → investigating → resolved), resolution notes, snapshots |
| **Reports** | 7/14/30/90-day summary + CSV exports (alerts, incidents) |
| **System Health** | Backend/API/DB/model status, CPU & memory (real readings, never fabricated), camera connectivity, pipeline count |
| **Settings** | Admin-only inference/pipeline configuration |

**AI detection engine** — YOLO11n (ultralytics) + ByteTrack. Classes: person,
car, motorcycle, bus, truck, bicycle. Frame-by-frame processing with tracking
IDs, confidence, bounding boxes, and persisted detection events. Tunable
inference resolution, frame stride, confidence threshold.

**Virtual boundary monitoring** — polygonal restricted zones on the frame.
Enter-events are detected with zone-state transitions (no repeat alerts per
frame). Snapshots and timestamps are saved; intrusions appear in Alerts and
Incidents.

**Security** — JWT auth with three roles (admin/operator/viewer), RTSP
credentials never returned or logged to the frontend, path-traversal-safe
snapshot serving, audit logging.

---

## Quick start (Windows-friendly)

### Requirements

- **Python 3.10+** (3.13 tested) — https://www.python.org/downloads/windows/
- **Node.js 18+** (20 LTS tested) — https://nodejs.org/
- ~4 GB disk for Python deps (CPU torch build)

### Backend (FastAPI + AI)

```powershell
cd backend

# 1. Install CPU-only torch first (much smaller than the default CUDA build)
pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu

# 2. Install the rest
pip install -r requirements.txt

# 3. Start the backend (loads YOLO on first use)
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

First run auto-downloads `yolo11n.pt` (~5 MB) on first analysis run.
The backend listens on **http://localhost:8000**.

### Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

The UI opens at **http://localhost:5173**. Vite proxies `/api` and `/ws` to
the backend at `127.0.0.1:8000`, so no CORS work is needed.

### Sign in

Configure account credentials through environment variables before startup.
No default credentials are provisioned. See [Configuration](#configuration).

### Recommended first run

1. **Sign in** → Overview (all stats come from the real backend)
2. **Camera Management** → add a camera or load bundled reference footage
3. **Live Monitoring** → pick the camera → press **Start analysis**
   - Live frames stream over WebSocket with boxes/IDs/confidence
   - **Zones** → draw a restricted zone (e.g. over a lane) → Save
4. Watch the run: detection events persist, intrusions fire when a tracked
   vehicle enters the zone
5. **Intrusion Alerts** → click the critical zone-entry alert → review the
   snapshot → **Acknowledge**
6. **Incident Management** → review the auto-created incident → add
   resolution notes → **Resolve**
7. **AI Analytics** / **Reports** → charts and CSV exports now reflect the
   run
8. **System Health** → honest live status

---

## Configuration

All settings read from environment variables. Nothing sensitive defaults
silently.

| Variable | Default | Meaning |
|---|---|---|
| `IBVAP_HOST` / `IBVAP_PORT` | `0.0.0.0` / `8000` | Backend bind |
| `IBVAP_DATABASE_URL` | SQLite in `storage/` | e.g. `postgresql+psycopg2://user:pass@host/db` |
| `IBVAP_SECRET` | Generated at process start | JWT signing secret |
| `IBVAP_TOKEN_TTL_HOURS` | `12` | Token lifetime |
| `IBVAP_ADMIN_USERNAME` / `IBVAP_ADMIN_PASSWORD` | None | Initial administrator account |
| `IBVAP_VIEWER_USERNAME` / `IBVAP_VIEWER_PASSWORD` | None | Initial viewer account |
| `IBVAP_OPERATOR_USERNAME` / `IBVAP_OPERATOR_PASSWORD` | None | Initial operator account |
| `IBVAP_MODEL` | `yolo11n.pt` | Model weights (auto-downloaded) |
| `IBVAP_IMG_SIZE` | `640` | Inference resolution |
| `IBVAP_CONFIDENCE` | `0.25` | Detection confidence threshold |
| `IBVAP_FRAME_STRIDE` | `2` | Process every Nth source frame |
| `IBVAP_MAX_UPLOAD_MB` | `500` | Upload size cap |
| `IBVAP_MAX_PIPELINES` | `2` | Concurrent analysis runs |
| `IBVAP_SAVE_ANNOTATED` | `1` | Save annotated MP4 per run |
| `IBVAP_NIGHT_START` / `IBVAP_NIGHT_END` | `20` / `6` | Night-movement window (hours) |
| `IBVAP_ALLOW_ORIGINS` | localhost:5173 | CORS allowlist |
| `IBVAP_RTSP_TIMEOUT` | `8` | RTSP connect timeout (s) |

The frontend can be pointed at a different backend with `IBVAP_BACKEND`
(`http://127.0.0.1:8000` by default, set in `frontend/vite.config.ts`).

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Public health check |
| `POST` | `/api/auth/login` | JWT auth (username/password) |
| `GET` | `/api/auth/me` | Current user + role |
| `GET/POST` | `/api/cameras` | List / create cameras |
| `PATCH/DELETE` | `/api/cameras/{id}` | Edit / delete |
| `POST` | `/api/cameras/{id}/connect` / `/disconnect` | Status control |
| `GET` | `/api/cameras/{id}/frame` | Latest annotated frame (JPEG) |
| `GET` | `/api/cameras/{id}/videos` | Uploaded footage for a camera |
| `POST` | `/api/videos/upload` | Upload MP4 (multipart) |
| `GET/POST` | `/api/zones` | Restricted zones |
| `POST` | `/api/analysis/start` / `/stop` | Start/stop AI analysis |
| `GET` | `/api/analysis/status/{id}` | Run state, progress, counts |
| `GET` | `/api/alerts` | List alerts (filter/search) |
| `PATCH` | `/api/alerts/{id}` | Acknowledge / resolve |
| `GET` | `/api/alerts/stats` | Alert counters |
| `GET` | `/api/incidents` | List incidents |
| `PATCH` | `/api/incidents/{id}` | Resolve / add notes |
| `GET` | `/api/analytics/overview` | Dashboard numbers |
| `GET` | `/api/analytics/trends?days=7` | Chart data |
| `GET` | `/api/reports/summary?days=N` | Report summary |
| `GET` | `/api/reports/alerts.csv` / `/incidents.csv` | CSV exports |
| `GET` | `/api/system/health` / `/about` | Health + metadata |
| `GET/PUT` | `/api/settings` | Admin inference settings |
| `GET` | `/api/snapshots/{filename}` | Alert/incident snapshots |
| `WS` | `/ws/monitor/{camera_id}` | Binary JPEG stream (annotated) |
| `WS` | `/ws/events` | JSON event feed (intrusions, progress) |

## Project layout

```
backend/
  app/
    main.py          FastAPI app, lifespan, event-loop wiring
    api/              REST + WebSocket routers (auth, cameras, videos,
                      analysis, alerts, incidents, zones, analytics,
                      system, reports, settings, snapshots, audit, ws)
    core/             config, database, security (JWT), logging
    detection/        YOLO engine, annotator
    tracking/         zone-state tracker
    video/            pipeline, manager, websocket stream
    models/           SQLAlchemy models + Pydantic schemas
    alerts/           alert service
    analytics/        stats service
    cameras/          camera service
    services/         audit logging
  storage/            sqlite db, uploads, snapshots, annotated, settings

frontend/
  src/
    components/       layout primitives (Sidebar, Topbar, Panel, Modal, …)
    pages/           Overview, Cameras, LiveMonitoring, AIAnalytics,
                     Alerts, Incidents, Reports, SystemHealth, Settings, Login
    api/             typed API client (JWT, error handling)
    context/         auth provider
    lib/             formatting helpers
    types.ts         shared TS types (mirror backend schemas)

```

## Notes & limitations

- **CPU-first.** The sample clip processes at a few fps on CPU.
- **SQLite by default.** PostgreSQL-ready — set `IBVAP_DATABASE_URL`.
- **No biometric identity watchlists.** The platform intentionally does not
  identify or track specific people. It detects and tracks generic objects.
- **Sample footage only.** Use authorized or synthetic footage. Do not process
  footage without rights.
- **Not for live security.** See the disclaimer above.

