"""Drawing helpers: bounding boxes, labels, track ids, restricted zones."""
from __future__ import annotations

import cv2
import numpy as np

# COCO class colors (BGR): person, car, motorcycle, bus, truck, bicycle
CLASS_COLORS = {
    0: (60, 220, 255),   # person - amber
    1: (80, 180, 255),   # bicycle - orange-ish
    2: (90, 220, 90),    # car - green
    3: (80, 200, 250),   # motorcycle - sky
    5: (200, 170, 90),   # bus - salmon
    7: (240, 120, 90),   # truck - red-ish
}

ZONE_COLOR = (45, 165, 255)    # blue BGR amber (bgr=(45,165,255))
ZONE_COLOR_ACTIVE = (40, 40, 255)


def draw_zone(frame, points, enabled: bool = True, active: bool = False) -> None:
    """Draw a normalized-points polygon on a BGR frame."""
    if len(points) < 3:
        return
    h, w = frame.shape[:2]
    pts = np.array([[int(p[0] * w), int(p[1] * h)] for p in points], dtype=np.int32)
    color = ZONE_COLOR_ACTIVE if active else ZONE_COLOR
    alpha = 0.18 if enabled else 0.08
    overlay = frame.copy()
    cv2.fillPoly(overlay, [pts], color)
    cv2.addWeighted(overlay, alpha, frame, 1 - alpha, 0, frame)
    cv2.polylines(frame, [pts], isClosed=True, color=color, thickness=2)
    # corner dots
    for (px, py) in pts:
        cv2.circle(frame, (int(px), int(py)), 4, color, -1)


def draw_detection(frame, x, y, w, h, class_id, name, conf, track_id=None) -> None:
    """Draw a single tracked box with label and track id."""
    color = CLASS_COLORS.get(class_id, (120, 220, 120))
    x1, y1 = int(x), int(y)
    x2 = int(x + w)
    y2 = int(y + h)
    cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
    label = f"{name} {conf:.2f}"
    if track_id is not None and track_id >= 0:
        label = f"ID {track_id} - {label}"
    (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
    th = th + 6
    ty1 = max(0, y1 - th)
    cv2.rectangle(frame, (x1, ty1), (x1 + tw + 8, y1), color, -1)
    cv2.putText(
        frame, label, (x1 + 4, ty1 + th - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (15, 18, 24), 1, cv2.LINE_AA
    )
