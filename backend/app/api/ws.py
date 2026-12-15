"""WebSocket endpoints.

/ws/monitor/{camera_id}  -> binary JPEG frames (with detection overlays)
/ws/events               -> JSON status/alert events

Both require a bearer token passed as the ``token`` query parameter (browsers
cannot set WS headers, and tokens in headers are safer than query for REST,
but the browser API forces query params here — kept short-lived and scoped).
"""
from __future__ import annotations

import asyncio
from typing import Optional

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.core.security import decode_token
from app.core.logging import get_logger
from app.video.stream import broadcaster

logger = get_logger("ibvap.ws")
router = APIRouter(prefix="/ws", tags=["ws"])


def _valid_token(token: Optional[str]) -> Optional[dict]:
    if not token:
        return None
    return decode_token(token)


@router.websocket("/monitor/{camera_id}")
async def ws_monitor(websocket: WebSocket, camera_id: int, token: Optional[str] = Query(default=None)):
    payload = _valid_token(token)
    if not payload:
        await websocket.close(code=4401, reason="Unauthorized")
        return
    await websocket.accept()
    broadcaster.add_frame_subscriber(camera_id, websocket)
    try:
        await websocket.send_json({"type": "monitor_ready", "camera_id": camera_id})
        while True:
            data = await websocket.receive_text()
            # client can send keepalives / close
            if data.strip().lower() in ("ping", "close"):
                break
    except Exception:
        pass
    finally:
        broadcaster.remove_frame_subscriber(camera_id, websocket)


@router.websocket("/events")
async def ws_events(websocket: WebSocket, token: Optional[str] = Query(default=None)):
    payload = _valid_token(token)
    if not payload:
        await websocket.close(code=4401, reason="Unauthorized")
        return
    await websocket.accept()
    broadcaster.add_event_subscriber(websocket)
    try:
        await websocket.send_json({"type": "events_ready", "role": payload.get("role")})
        while True:
            data = await websocket.receive_text()
            if data.strip().lower() in ("ping", "close"):
                break
    except Exception:
        pass
    finally:
        broadcaster.remove_event_subscriber(websocket)
