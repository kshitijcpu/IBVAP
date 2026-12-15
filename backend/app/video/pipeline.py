"""The detection pipeline — processes a video file frame by frame.

Flow per processed frame:
  1. YOLO + ByteTrack inference  (detection/engine.py)
  2. Draw boxes / track ids / labels / restricted zones
  3. Zone-state transitions -> intrusion alerts + incidents + snapshots
  4. Persist detection events (throttled) and aggregate counters
  5. Broadcast JPEG + events to the live view over WebSockets
  6. Write an annotated MP4 (optional)

The pipeline is CPU-first: it samples every Nth source frame and only keeps the
configured COCO classes (person, car, motorcycle, bus, truck, bicycle).
"""
from __future__ import annotations

import threading
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

import cv2

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.logging import get_logger
from app.detection.annotator import draw_detection, draw_zone
from app.detection.engine import get_engine
from app.models.db import DetectionEvent, Alert, Incident, Camera, RestrictedZone, VideoFile, utcnow
from app.tracking.zones import ZoneTracker, point_in_zone
from app.video.stream import broadcaster, broadcast_threadsafe

logger = get_logger("ibvap.pipeline")

IMG_QUALITY = 78
EVENT_WRITE_INTERVAL_SEC = 0.12


class PipelineRun:
    def __init__(self, camera_id: int, video_file_id: Optional[int], opts: dict) -> None:
        self.camera_id = camera_id
        self.video_file_id = video_file_id
        self.opts = opts  # imgsz, stride, confidence, save_video
        self.state = "starting"  # starting|running|completed|stopped|error
        self.progress = 0.0
        self.frame_idx = 0
        self.total_frames = 0
        self.fps = 0.0
        self.people_count = 0
        self.vehicle_count = 0
        self.detection_count = 0
        self.intrusion_count = 0
        self.zones_armed = 0
        self.started_at: Optional[datetime] = None
        self.completed_at: Optional[datetime] = None
        self.error: Optional[str] = None
        self.lock = threading.Lock()
        self._stop_requested = False
        self._last_frame_at = 0.0
        self._event_write_at = 0.0
        self._person_alert_at = 0.0
        self._vehicle_alert_at = 0.0
        self._night_alert_at = 0.0

    def snapshot_state(self) -> dict:
        with self.lock:
            return dict(
                running=self.state in ("starting", "running"),
                camera_id=self.camera_id,
                state=self.state,
                progress=self.progress,
                frame_idx=self.frame_idx,
                total_frames=self.total_frames,
                fps=self.fps,
                people_count=self.people_count,
                vehicle_count=self.vehicle_count,
                started_at=self.started_at,
                completed_at=self.completed_at,
                error=self.error,
                zones_armed=self.zones_armed,
                detection_count=self.detection_count,
                intrusion_count=self.intrusion_count,
            )

    def _set(self, **kwargs) -> None:
        with self.lock:
            for k, v in kwargs.items():
                setattr(self, k, v)

    def request_stop(self) -> None:
        self._stop_requested = True

    @property
    def stop_requested(self) -> bool:
        return self._stop_requested


class VideoPipeline(threading.Thread):
    def __init__(self, run: PipelineRun, manager=None) -> None:
        super().__init__(
            daemon=True,
            name=f"ibvap-pipeline-{run.camera_id}",
            target=self._execute_and_finish,
        )
        self.run_obj = run
        self.manager = manager

    # ------------------------------------------------------------------
    def _execute_and_finish(self) -> None:
        try:
            self._execute()
        except Exception as exc:  # noqa: BLE001
            logger.exception("pipeline failed: %s", exc)
            self.run_obj._set(state="error", error=str(exc), completed_at=utcnow())
            self._emit_event({"type": "pipeline_error", "error": str(exc)})
        finally:
            if self.manager is not None:
                try:
                    self.manager.finish(self.run_obj)
                except Exception:
                    pass

    # ------------------------------------------------------------------
    def _session(self):
        return SessionLocal()

    def _emit_event(self, payload: dict) -> None:
        payload.update({"camera_id": self.run_obj.camera_id, "ts": time.time()})
        try:
            broadcast_threadsafe(broadcaster.send_event(payload))
        except Exception:
            pass

    def _emit_progress(self) -> None:
        self._emit_event({
            "type": "pipeline_progress",
            "state": self.run_obj.state,
            "progress": self.run_obj.progress,
            "frame_idx": self.run_obj.frame_idx,
            "total_frames": self.run_obj.total_frames,
            "people_count": self.run_obj.people_count,
            "vehicle_count": self.run_obj.vehicle_count,
            "detection_count": self.run_obj.detection_count,
            "intrusion_count": self.run_obj.intrusion_count,
            "fps": self.run_obj.fps,
        })

    def _save_snapshot(self, frame, suffix: str) -> Optional[str]:
        try:
            snap_dir = settings.snapshot_dir
            snap_dir.mkdir(parents=True, exist_ok=True)
            ts = datetime.utcnow().strftime("%Y%m%dT%H%M%S%f")
            path = snap_dir / f"cam{self.run_obj.camera_id}_{ts}_{suffix}.jpg"
            cv2.imwrite(str(path), frame, [cv2.IMWRITE_JPEG_QUALITY, 82])
            return str(path)
        except Exception as exc:  # noqa: BLE001
            logger.warning("snapshot save failed: %s", exc)
            return None

    def _is_night(self) -> bool:
        now = datetime.now()
        h = now.hour
        start, end = settings.night_start_hour, settings.night_end_hour
        if start <= end:
            return start <= h < end
        return h >= start or h < end

    def _execute(self) -> None:
        run = self.run_obj
        imgsz = int(run.opts.get("imgsz", settings.default_imgsz))
        stride = max(1, int(run.opts.get("stride", settings.default_stride)))
        conf = float(run.opts.get("confidence", settings.default_conf))
        save_video = bool(run.opts.get("save_video", True))

        engine = get_engine()
        if not engine.is_ready():
            run._set(state="error", error=engine.load_error or "YOLO engine unavailable", completed_at=utcnow())
            self._emit_event({"type": "pipeline_error", "error": run.error})
            return

        db = self._session()
        try:
            camera = db.get(Camera, run.camera_id)
            if camera is None:
                run._set(state="error", error="Camera not found", completed_at=utcnow())
                return

            video_file = None
            if run.video_file_id is not None:
                video_file = db.get(VideoFile, run.video_file_id)
            if video_file is None:
                video_file = (
                    db.query(VideoFile)
                    .filter(VideoFile.camera_id == run.camera_id)
                    .order_by(VideoFile.created_at.desc())
                    .first()
                )
            if video_file is None:
                run._set(
                    state="error",
                    error="No video file attached to this camera. Upload footage first.",
                    completed_at=utcnow(),
                )
                return

            path = str(video_file.stored_path)
            if not Path(path).exists():
                run._set(state="error", error="Video file missing from storage", completed_at=utcnow())
                return

            cap = cv2.VideoCapture(path)
            total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 25.0)
            w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
            h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
            if total <= 0 or w <= 0 or h <= 0:
                cap.release()
                run._set(state="error", error="Could not read video metadata", completed_at=utcnow())
                return

            run._set(total_frames=total, fps=0.0, state="running", started_at=utcnow())
            self._emit_event({"type": "pipeline_started", "total_frames": total, "fps": fps})

            zones = (
                db.query(RestrictedZone)
                .filter(RestrictedZone.camera_id == run.camera_id, RestrictedZone.enabled == True)  # noqa: E712
                .all()
            )
            run._set(zones_armed=len(zones))
            zone_tracker = ZoneTracker()

            people_total = 0
            vehicle_total = 0
            detection_total = 0
            intrusion_total = 0
            unique_tracks: set[int] = set()

            out_path = None
            writer: Optional[cv2.VideoWriter] = None
            if save_video and settings.save_annotated_video and 0 < total <= settings.max_annotated_frames:
                settings.annotated_dir.mkdir(parents=True, exist_ok=True)
                ts = datetime.utcnow().strftime("%Y%m%dT%H%M%S")
                out_path = settings.annotated_dir / f"cam{run.camera_id}_{ts}.mp4"
                try:
                    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
                    writer = cv2.VideoWriter(str(out_path), fourcc, min(fps if fps > 0 else 25.0, 30.0), (w, h))
                except Exception:
                    writer = None

            frame_idx = 0
            processed = 0
            t_start = time.time()
            try:
                while True:
                    if run.stop_requested:
                        break
                    ok, frame = cap.read()
                    if not ok:
                        break
                    frame_idx += 1
                    if (frame_idx - 1) % stride != 0:
                        continue

                    now = time.time()
                    res = engine.track_frame(frame, imgsz=imgsz, conf=conf)
                    if res is None:
                        continue

                    annotated = frame.copy()
                    for zone in zones:
                        draw_zone(annotated, zone.points, active=False)

                    boxes = res.boxes
                    n_detections = 0
                    intrusion_now = False
                    has_person = False
                    has_vehicle = False
                    xyxy_rows: list[tuple[int, int, float, float, float, float, float, float]] = []

                    for i in range(len(boxes)):
                        cls_id = int(boxes.cls[i])
                        if cls_id not in settings.detection_classes:
                            continue
                        track_id = int(boxes.id[i]) if boxes.id is not None else -1
                        conf_val = float(boxes.conf[i])
                        xyxy_val = boxes.xyxy[i].detach().cpu().numpy()
                        x1, y1, x2, y2 = xyxy_val
                        bw = float(x2 - x1)
                        bh = float(y2 - y1)
                        name = settings.detection_class_names.get(cls_id, str(cls_id))

                        draw_detection(annotated, x1, y1, bw, bh, cls_id, name, conf_val, track_id)
                        n_detections += 1
                        if track_id >= 0:
                            unique_tracks.add(track_id)
                        detection_total += 1
                        if cls_id == 0:
                            people_total += 1
                            has_person = True
                        elif cls_id in settings.vehicle_classes:
                            vehicle_total += 1
                            has_vehicle = True

                        xyxy_rows.append((track_id, cls_id, conf_val, x1, y1, bw, bh, 0.0))

                        cx = (x1 + x2) / 2.0 / w
                        cy = (y1 + y2) / 2.0 / h
                        for zone in zones:
                            inside = point_in_zone(zone.points, cx, cy)
                            transition = zone_tracker.update(zone.id, track_id if track_id >= 0 else -1, inside)
                            if transition == "entered":
                                intrusion_now = True
                                intrusion_total += 1
                                snapshot = self._save_snapshot(annotated, f"intrusion_z{zone.id}_t{track_id}")
                                self._record_intrusion(db, zone, track_id, name, conf_val, snapshot, frame_idx)
                                self._emit_event({
                                    "type": "intrusion",
                                    "zone_id": zone.id,
                                    "track_id": track_id,
                                    "class_name": name,
                                    "confidence": conf_val,
                                    "frame": frame_idx,
                                })

                    # night-movement alert (rate-limited, only when not intruding)
                    if not intrusion_now and n_detections > 0 and self._is_night() and (now - self.run_obj._night_alert_at) > 60:
                        self.run_obj._night_alert_at = now
                        self._record_category_alert(db, "night_movement", "high", "Night-time movement detected",
                                                    f"{n_detections} tracked object(s) detected during night window",
                                                    annotated)

                    # throttled per-class alerts
                    if has_person and (now - self.run_obj._person_alert_at) > 60:
                        self.run_obj._person_alert_at = now
                        self._record_category_alert(db, "person_detected", "medium", "Person detected",
                                                    "Tracked person(s) detected in the monitored camera", annotated)
                    if has_vehicle and (now - self.run_obj._vehicle_alert_at) > 60:
                        self.run_obj._vehicle_alert_at = now
                        self._record_category_alert(db, "vehicle_detected", "medium", "Vehicle detected",
                                                    "Tracked vehicle(s) detected in the monitored camera", annotated)

                    # persist throttled detection events
                    if n_detections > 0 and (now - self.run_obj._event_write_at) > EVENT_WRITE_INTERVAL_SEC:
                        self.run_obj._event_write_at = now
                        self._persist_detection_events(db, xyxy_rows, frame_idx)

                    if writer is not None:
                        writer.write(annotated)

                    # websocket frame broadcast (throttled)
                    if now - self.run_obj._last_frame_at >= 0.1:
                        self.run_obj._last_frame_at = now
                        ok_jpg, jpeg = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, IMG_QUALITY])
                        if ok_jpg:
                            try:
                                data = jpeg.tobytes()
                                broadcast_threadsafe(broadcaster.send_frame(run.camera_id, data))
                                if self.manager is not None:
                                    self.manager.set_last_frame(run.camera_id, data)
                            except Exception:
                                pass

                    processed += 1
                    self.run_obj._set(
                        frame_idx=frame_idx,
                        progress=min(1.0, frame_idx / max(total, 1)),
                        people_count=people_total,
                        vehicle_count=vehicle_total,
                        detection_count=detection_total,
                        intrusion_count=intrusion_total,
                        fps=processed / max(time.time() - t_start, 0.001),
                    )
                    if processed % 25 == 0:
                        self._emit_progress()

            finally:
                cap.release()
                if writer is not None:
                    try:
                        writer.release()
                    except Exception:
                        pass

            # finalize video_file bookkeeping
            try:
                db.refresh(video_file)
                video_file.status = "completed" if not run.error else "failed"
                video_file.analysis_run = (video_file.analysis_run or 0) + 1
                db.commit()
            except Exception:
                pass

            # default camera status to online after a successful run
            try:
                db.refresh(camera)
                camera.status = "online"
                camera.updated_at = utcnow()
                db.commit()
            except Exception:
                pass

            if run.error is None:
                if run.stop_requested:
                    run._set(state="stopped")
                else:
                    run._set(state="completed", progress=1.0)
                run._set(completed_at=utcnow())
                self._emit_event({
                    "type": "pipeline_finished",
                    "state": run.state,
                    "intrusions": intrusion_total,
                    "people": people_total,
                    "vehicles": vehicle_total,
                    "detections": detection_total,
                    "tracks": len(unique_tracks),
                })
            self._emit_progress()
        finally:
            try:
                db.close()
            except Exception:
                pass

    # ------------------------------------------------------------------
    def _record_intrusion(self, db, zone, track_id, class_name, conf_val, snapshot, frame_idx) -> None:
        """Create alert + incident + audit; called exactly once per transition."""
        try:
            title = f"Zone entry: {zone.name}"
            desc = (
                f"Tracked {class_name} (ID {track_id}) entered restricted zone '{zone.name}' "
                f"(frame {frame_idx}, confidence {conf_val:.2f})"
            )
            alert = Alert(
                camera_id=self.run_obj.camera_id,
                category="zone_entry",
                severity="critical",
                title=title,
                description=desc,
                status="open",
                snapshot_path=snapshot,
                event_time=utcnow(),
                created_at=utcnow(),
                updated_at=utcnow(),
            )
            db.add(alert)
            db.flush()
            incident = Incident(
                camera_id=self.run_obj.camera_id,
                alert_id=alert.id,
                title=title,
                incident_type="zone_entry",
                status="open",
                priority="high",
                description=desc,
                snapshot_path=snapshot,
                detected_at=utcnow(),
                created_at=utcnow(),
            )
            db.add(incident)
            db.commit()
            try:
                from app.services.audit import log as audit_log

                audit_log("system", "zone_intrusion", f"zone:{zone.id}", f"track_id={track_id} conf={conf_val:.2f}")
            except Exception:
                pass
        except Exception:
            logger.exception("failed to create intrusion alert/incident")

    def _record_category_alert(self, db, category, severity, title, description, frame) -> None:
        try:
            snapshot = self._save_snapshot(frame, category)
            alert = Alert(
                camera_id=self.run_obj.camera_id,
                category=category,
                severity=severity,
                title=title,
                description=description,
                status="open",
                snapshot_path=snapshot,
                event_time=utcnow(),
                created_at=utcnow(),
                updated_at=utcnow(),
            )
            db.add(alert)
            db.commit()
            self._emit_event({
                "type": "alert_created",
                "alert_id": alert.id,
                "category": category,
                "severity": severity,
                "title": title,
            })
        except Exception:
            logger.exception("failed to create category alert: %s", category)

    def _persist_detection_events(self, db, xyxy_rows, frame_idx) -> None:
        try:
            ts = utcnow()
            for track_id, cls_id, conf_val, x1, y1, bw, bh, _unused in xyxy_rows:
                db.add(DetectionEvent(
                    camera_id=self.run_obj.camera_id,
                    video_file_id=self.run_obj.video_file_id,
                    frame_number=frame_idx,
                    timestamp=ts,
                    track_id=track_id,
                    class_id=cls_id,
                    class_name=settings.detection_class_names.get(cls_id, str(cls_id)),
                    confidence=conf_val,
                    x=float(x1), y=float(y1),
                    w=float(bw), h=float(bh),
                    kind="detection",
                ))
            db.commit()
        except Exception as exc:  # noqa: BLE001
            logger.warning("detection event persist failed: %s", exc)


def start_pipeline(camera_id: int, video_file_id: Optional[int], opts: dict, manager) -> PipelineRun:
    """Start a pipeline thread; returns the run object. Raises ValueError if already running."""
    db = SessionLocal()
    try:
        camera = db.get(Camera, camera_id)
        if camera is None:
            raise ValueError("Camera not found")

        video_file = None
        if video_file_id is not None:
            video_file = db.get(VideoFile, video_file_id)
            if video_file is None:
                raise ValueError("Video file not found")
            if video_file.camera_id != camera_id:
                raise ValueError("Video file does not belong to this camera")
        else:
            if camera.stream_type == "rtsp":
                raise ValueError(
                    "RTSP streams are not available for frame analysis. Upload an MP4 to run analysis."
                )
            video_file = (
                db.query(VideoFile)
                .filter(VideoFile.camera_id == camera_id)
                .order_by(VideoFile.created_at.desc())
                .first()
            )
            if video_file is None:
                raise ValueError("No video file attached to this camera. Upload footage first.")

        run = PipelineRun(camera_id=camera_id, video_file_id=video_file.id, opts=opts)
        run._set(total_frames=int(video_file.frame_count or 0))
        pipeline = VideoPipeline(run, manager=manager)
        pipeline.start()
        return run
    finally:
        db.close()
