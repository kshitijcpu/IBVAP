"""Restricted-zone geometry and state transitions (no fake detections)."""
from __future__ import annotations

import cv2
import numpy as np


def polygon_mask(points, width: int, height: int) -> np.ndarray:
    """Points are normalized [0..1] pairs; returns a boolean mask of the region."""
    pts = np.array([[int(p[0] * width), int(p[1] * height)] for p in points], dtype=np.int32)
    mask = np.zeros((height, width), dtype=np.uint8)
    cv2.fillPoly(mask, [pts], 1)
    return mask.astype(bool)


def point_in_zone(points, x: float, y: float) -> bool:
    """x, y normalized 0..1. Uses matplotlib-free winding via cv2."""
    if len(points) < 3:
        return False
    # scale to a large square so cv2.pointPolygonTest is robust
    S = 2000.0
    pts = np.array([[int(p[0] * S), int(p[1] * S)] for p in points], dtype=np.int32)
    p = np.array([[x * S, y * S]], dtype=np.float32)
    # cv2.pointPolygonTest returns >0 inside, 0 on edge, <0 outside
    return cv2.pointPolygonTest(pts, (float(p[0][0]), float(p[0][1])), False) >= 0


class ZoneTracker:
    """Tracks per-track inside/outside state per zone to avoid duplicate alerts."""

    def __init__(self) -> None:
        # key: (zone_id, track_id) -> inside(bool)
        self._inside: dict[tuple[int, int], bool] = {}

    def reset(self) -> None:
        self._inside.clear()

    def update(self, zone_id: int, track_id: int, inside: bool) -> str:
        """Returns 'entered' | 'exited' | 'none'."""
        key = (zone_id, track_id)
        prev = self._inside.get(key, False)
        self._inside[key] = inside
        if inside and not prev:
            return "entered"
        if not inside and prev:
            return "exited"
        return "none"

    def zones_seen(self) -> list[int]:
        return sorted({z for (z, _t) in self._inside})
