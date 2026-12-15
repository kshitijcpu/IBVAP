"""WebSocket broadcasting — frames (binary JPEG) and JSON events.

The API layer owns the websocket endpoints; the video pipeline publishes to this
manager without knowing anything about websockets.
"""
from __future__ import annotations

import asyncio
import time
from typing import Any, Callable, Optional

from app.core.logging import get_logger

logger = get_logger("ibvap.stream")


class FrameBroadcaster:
    """Tracks active frame-stream subscribers per camera.

    The frontend connects to /ws/monitor/{camera_id}; each publish fans out to
    those sockets. A JSON ``event`` channel is separate (/ws/events) so status,
   alert and progress messages never bloat the frame stream.
    """

    def __init__(self) -> None:
        self._frame_subscribers: dict[int, list] = {}
        self._event_subscribers: list = []
        self._last_frame_sent: dict[int, float] = {}
        self.min_interval_sec = 0.12  # throttle frame fan-out

    # --- frame subscribers ---
    def add_frame_subscriber(self, camera_id: int, ws) -> None:
        self._frame_subscribers.setdefault(camera_id, []).append(ws)

    def remove_frame_subscriber(self, camera_id: int, ws) -> None:
        subs = self._frame_subscribers.get(camera_id)
        if subs and ws in subs:
            subs.remove(ws)
            if not subs:
                self._frame_subscribers.pop(camera_id, None)

    def has_frame_subscribers(self, camera_id: int) -> bool:
        subs = self._frame_subscribers.get(camera_id)
        return bool(subs)

    async def send_frame(self, camera_id: int, jpeg: bytes) -> None:
        now = time.time()
        last = self._last_frame_sent.get(camera_id, 0.0)
        if now - last < self.min_interval_sec:
            return
        self._last_frame_sent[camera_id] = now
        subs = self._frame_subscribers.get(camera_id) or []
        if not subs:
            return
        for ws in list(subs):
            try:
                await ws.send_bytes(jpeg)
            except Exception as exc:
                logger.warning("send_frame error: %s", exc)
                try:
                    self._frame_subscribers[camera_id] = [x for x in subs if x is not ws]
                    if not self._frame_subscribers[camera_id]:
                        del self._frame_subscribers[camera_id]
                except Exception:
                    pass

    # --- event subscribers ---
    def add_event_subscriber(self, ws) -> None:
        self._event_subscribers.append(ws)

    def remove_event_subscriber(self, ws) -> None:
        if ws in self._event_subscribers:
            self._event_subscribers.remove(ws)

    async def send_event(self, event: dict[str, Any]) -> None:
        dead = []
        for ws in list(self._event_subscribers):
            try:
                await ws.send_json(event)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self._event_subscribers.remove(ws)


broadcaster = FrameBroadcaster()


def broadcast_threadsafe(coro) -> None:
    """Fire-and-forget async broadcast from a pipeline thread."""
    try:
        loop = asyncio.get_running_loop()
        # already in the event loop (e.g. called from async context); schedule
        loop.create_task(coro)
        return
    except RuntimeError:
        pass
    # no running loop in this thread; use the persistent global loop
    from app.main import get_event_loop

    loop = get_event_loop()

    def _schedule() -> None:
        try:
            loop.create_task(coro)
        except Exception as exc:  # noqa: BLE001
            logger.warning("broadcast task failed: %s", exc)

    try:
        loop.call_soon_threadsafe(_schedule)
    except Exception as exc:  # noqa: BLE001
        logger.warning("broadcast failed: %s", exc)
