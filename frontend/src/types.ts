export interface CameraOut {
  id: number;
  name: string;
  location: string;
  stream_type: "file" | "rtsp";
  sample_source?: string | null;
  status: "online" | "offline" | "unknown";
  description?: string | null;
  ai_enabled: boolean;
  created_at: string;
  updated_at: string;
  video_count: number;
  active_pipelines: number;
  latest_frame_at?: string | null;
  last_seen_detections: number;
}

export interface VideoFileOut {
  id: number;
  camera_id: number;
  filename: string;
  size_bytes: number;
  duration_sec: number;
  fps: number;
  width: number;
  height: number;
  frame_count: number;
  status: string;
  analysis_run: number;
  created_at: string;
}

export interface AnalysisStatus {
  running: boolean;
  camera_id: number;
  state: string;
  progress: number;
  frame_idx: number;
  total_frames: number;
  fps: number;
  fps_display: number;
  people_count: number;
  vehicle_count: number;
  started_at?: string | null;
  completed_at?: string | null;
  error?: string | null;
  zones_armed: number;
  detection_count: number;
  intrusion_count: number;
}

export interface ZonePoint {
  x: number;
  y: number;
}

export interface ZoneOut {
  id: number;
  camera_id: number;
  name: string;
  points: [number, number][];
  enabled: boolean;
  created_at: string;
}

export interface AlertOut {
  id: number;
  camera_id: number;
  camera_name?: string | null;
  category: "zone_entry" | "person_detected" | "vehicle_detected" | "night_movement" | "camera_disconnected";
  severity: "low" | "medium" | "high" | "critical";
  title: string;
  description?: string | null;
  status: "open" | "acknowledged" | "resolved";
  snapshot_path?: string | null;
  event_time: string;
  acknowledged_at?: string | null;
  acknowledged_by?: string | null;
  resolved_at?: string | null;
  created_at: string;
}

export interface IncidentOut {
  id: number;
  camera_id: number;
  camera_name?: string | null;
  alert_id?: number | null;
  title: string;
  incident_type: string;
  status: "open" | "investigating" | "resolved" | "closed";
  priority: "low" | "medium" | "high" | "critical";
  description?: string | null;
  snapshot_path?: string | null;
  resolution_notes?: string | null;
  detected_at: string;
  created_at: string;
  resolved_at?: string | null;
}

export interface Overview {
  total_cameras: number;
  online_cameras: number;
  offline_cameras: number;
  active_pipelines: number;
  people_detected: number;
  vehicles_detected: number;
  incidents_open: number;
  incidents_total: number;
  alerts_open: number;
  alerts_total: number;
  zones_active: number;
  detection_events_total: number;
  fps_display: number;
  model_ready: boolean;
  active_detections_in_flight?: number;
}

export interface TrendBucket {
  label: string;
  people: number;
  vehicles: number;
  incidents: number;
}

export interface DistributionItem {
  category: string;
  count: number;
}

export interface CameraStat {
  camera_id: number;
  camera_name: string;
  status: string;
  events: number;
  alerts: number;
}

export interface TrendReport {
  trend: TrendBucket[];
  distribution: DistributionItem[];
  camera_stats: CameraStat[];
  by_day: TrendBucket[];
  days: number;
}

export interface HealthStatus {
  api: string;
  database: string;
  model: string;
  model_ready: boolean;
  model_load_error?: string | null;
  cpu_percent: number | null;
  memory_percent: number | null;
  uptime_seconds: number;
  cameras: { total: number; online: number; processing: number };
  pipelines: { active: number; max: number };
  counts: { zones: number; alerts: number; detection_events: number };
  timestamp: string;
}

export interface AuditEntry {
  id: number;
  actor: string;
  action: string;
  resource?: string | null;
  details?: string | null;
  created_at: string;
}

export interface SnapshotUploadResult {
  message: string;
}

export interface ReportSummary {
  period_days: number;
  generated_at: string;
  cameras_total: number;
  cameras_online: number;
  alerts_total: number;
  alerts_open: number;
  incidents_total: number;
  incidents_open: number;
  detection_events: number;
  zones_active: number;
}
