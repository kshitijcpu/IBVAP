import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Square,
  Scan,
  Maximize2,
  Loader2,
  Plus,
  Trash2,
  X,
  Camera,
  Layers,
  AlertTriangle,
  Wifi,
  WifiOff,
  CheckCircle2,
  Settings2,
} from "lucide-react";
import { api, apiUrl, wsUrl, getToken, ApiError } from "../api/client";
import type { CameraOut, AnalysisStatus, ZoneOut } from "../types";
import { Panel, PanelHeader } from "../components/Panel";
import { EmptyState, Skeleton } from "../components/EmptyState";
import { Modal } from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";
import { ProgressBar } from "../components/StatCard";
import { useAuth } from "../context/AuthContext";

function fpsFromStatus(s: AnalysisStatus | null): number {
  if (!s) return 0;
  return s.fps || s.fps_display || 0;
}

export function LiveMonitoring() {
  const { canWrite, user } = useAuth();
  const [cameras, setCameras] = useState<CameraOut[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [status, setStatus] = useState<AnalysisStatus | null>(null);
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const [events, setEvents] = useState<Array<{ id: number; text: string; kind: string }>>([]);
  const [settings, setSettings] = useState({ imgsz: 416, stride: 2, confidence: 0.3, saveVideo: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [zoneEditorOpen, setZoneEditorOpen] = useState(false);

  const selected = cameras.find((c) => c.id === selectedId) ?? null;
  const urlRef = useRef<string | null>(null);
  const eventIdRef = useRef(0);
  const lastFrameUrlCleanup = useRef<(() => void) | null>(null);

  // ---- load cameras ----
  useEffect(() => {
    (async () => {
      try {
        const list = await api.cameras();
        setCameras(list);
        if (list.length > 0) setSelectedId((cur) => cur ?? list[0].id);
      } catch {
        /* ignore */
      }
    })();
  }, []);

  // ---- poll analysis status ----
  useEffect(() => {
    if (!selectedId) return;
    let mounted = true;
    const tick = async () => {
      try {
        const s = await api.analysisStatus(selectedId);
        if (mounted) setStatus(s);
      } catch {
        /* ignore */
      }
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, [selectedId]);

  // ---- WS frame subscription ----
  useEffect(() => {
    if (!selectedId) return;
    const token = getToken();
    if (!token) return;

    const ws = new WebSocket(wsUrl(`/ws/monitor/${selectedId}?token=${encodeURIComponent(token)}`));
    ws.binaryType = "arraybuffer";

    const cleanup = () => {
      if (lastFrameUrlCleanup.current) lastFrameUrlCleanup.current();
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data === "string") {
        // control message
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "monitor_ready") return;
        } catch {
          return;
        }
      }
      // binary JPEG
      const blob = new Blob([ev.data], { type: "image/jpeg" });
      const url = URL.createObjectURL(blob);
      if (lastFrameUrlCleanup.current) lastFrameUrlCleanup.current();
      setFrameUrl(url);
      lastFrameUrlCleanup.current = () => URL.revokeObjectURL(url);
    };

    ws.onerror = () => {};
    ws.onclose = () => {
      cleanup();
    };

    return () => {
      ws.close();
      cleanup();
    };
  }, [selectedId]);

  // ---- WS event subscription (global) ----
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    const ws = new WebSocket(wsUrl(`/ws/events?token=${encodeURIComponent(token)}`));
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        const id = ++eventIdRef.current;
        const kind = msg.type === "alert_created" ? "alert" : msg.type === "intrusion" ? "intrusion" : "info";
        const text =
          msg.type === "intrusion"
            ? `Zone intrusion — ${msg.class_name ?? "object"} (ID ${msg.track_id}) in ${msg.zone_id ? "zone #" + msg.zone_id : "restricted zone"}`
            : msg.type === "alert_created"
              ? `${msg.title ?? "Alert"} (${msg.category ?? "alert"})`
              : msg.type === "pipeline_finished"
                ? `Analysis finished — ${msg.intrusions ?? 0} intrusion(s)`
                : msg.type === "pipeline_started"
                  ? "Analysis started"
                  : msg.type === "pipeline_error"
                    ? `Pipeline error: ${msg.error ?? "unknown"}`
                    : msg.type === "pipeline_progress"
                      ? null
                      : null;
        if (!text) return;
        setEvents((prev) => [{ id, text, kind }, ...prev].slice(0, 6));
      } catch {
        /* ignore */
      }
    };
    ws.onerror = () => {};
    return () => ws.close();
  }, []);

  const start = async () => {
    if (!selectedId) return;
    setBusy(true);
    setError(null);
    try {
      await api.startAnalysis({
        camera_id: selectedId,
        imgsz: settings.imgsz,
        stride: settings.stride,
        confidence: settings.confidence,
        save_video: settings.saveVideo,
      });
      setToast({ kind: "ok", text: "AI analysis started" });
      setTimeout(() => setToast(null), 3000);
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : "Start analysis failed");
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await api.stopAnalysis(selectedId);
      setToast({ kind: "ok", text: "Stop requested" });
      setTimeout(() => setToast(null), 2000);
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : "Stop failed");
    } finally {
      setBusy(false);
    }
  };

  const isRunning = status?.state === "starting" || status?.state === "running";

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed right-5 top-5 z-50 max-w-sm rounded-xl border border-ok/30 bg-[#0D2117] px-4 py-3 text-sm text-emerald-100 shadow-2xl">
          {toast.text}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-100">Live Monitoring</h2>
          <p className="mt-0.5 text-sm text-muted">
            {cameras.length} camera{cameras.length === 1 ? "" : "s"} · {cameras.filter((c) => c.status === "online").length} online
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            isRunning ? (
              <button onClick={stop} disabled={busy} className="btn btn-danger">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />}
                Stop analysis
              </button>
            ) : (
              <button onClick={start} disabled={busy || !selectedId} className="btn btn-primary">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Start analysis
              </button>
            )
          )}
          <button onClick={() => setZoneEditorOpen(true)} disabled={!selectedId} className="btn btn-ghost">
            <Scan className="h-4 w-4" /> Zone editor
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-warn/30 bg-warn/10 px-4 py-2.5 text-sm text-amber-100">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[260px_1fr]">
        {/* Camera selector */}
        <Panel className="h-fit">
          <PanelHeader title="Cameras" subtitle="Select a camera" />
          <div className="max-h-96 space-y-1.5 overflow-y-auto p-2">
            {cameras.length === 0 && (
              <p className="px-2 py-4 text-center text-xs text-muted">No cameras yet — add one on the Camera Management page.</p>
            )}
            {cameras.map((cam) => (
              <button
                key={cam.id}
                onClick={() => setSelectedId(cam.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-all ${
                  cam.id === selectedId
                    ? "border-accent/40 bg-accent/10"
                    : "border-cardline bg-[#0C1420] hover:border-[#2A3A57]"
                }`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${cam.status === "online" ? "bg-ok" : "bg-crit"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-slate-200">{cam.name}</span>
                  <span className="block text-[10px] text-muted">{cam.location || "No location"}</span>
                </span>
                {cam.id === selectedId && isRunning && <span className="live-dot h-2 w-2 rounded-full bg-ok" />}
              </button>
            ))}
          </div>
        </Panel>

        {/* Main monitor */}
        <div className="space-y-4">
          <Panel>
            <div className="relative overflow-hidden rounded-xl">
              {frameUrl ? (
                <img
                  src={frameUrl}
                  alt="Live annotated feed"
                  className="aspect-video w-full bg-black object-contain"
                />
              ) : (
                <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-black/40">
                  <Camera className="h-10 w-10 text-slate-600" />
                  <p className="text-sm text-slate-400">
                    {selectedId ? "Waiting for processed frames…" : "Select a camera"}
                  </p>
                  <p className="text-xs text-subtle">Start analysis to stream annotated frames</p>
                </div>
              )}
              {/* HUD overlay */}
              {selected && (
                <>
                  <div className="absolute left-3 top-3 flex items-center gap-2 rounded-lg bg-black/60 px-3 py-1.5 backdrop-blur">
                    <span className={`h-2 w-2 rounded-full ${isRunning ? "bg-ok live-dot" : selected.status === "online" ? "bg-ok" : "bg-slate-500"}`} />
                    <span className="font-display text-xs font-semibold text-slate-100">{selected.name}</span>
                  </div>
                  <div className="absolute right-3 top-3 flex items-center gap-2">
                    <button onClick={() => setFullscreen(true)} className="rounded-lg bg-black/60 p-2 text-slate-300 backdrop-blur transition-colors hover:bg-black/80 focus-ring" title="Fullscreen">
                      <Maximize2 className="h-4 w-4" />
                    </button>
                  </div>
                  {isRunning && (
                    <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-lg bg-black/60 px-2.5 py-1.5 backdrop-blur">
                      <span className="font-mono text-[11px] text-emerald-300">REC</span>
                      <span className="font-mono text-[11px] text-slate-300">{fpsFromStatus(status).toFixed(1)} fps</span>
                    </div>
                  )}
                </>
              )}
            </div>
          </Panel>

          {/* Status strip */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Metric icon={<Wifi className="h-4 w-4" />} label="Connectivity" value={selected?.status ?? "—"} ok={selected?.status === "online"} />
            <Metric icon={<Layers className="h-4 w-4" />} label="Processing" value={status ? status.state : "idle"} ok={isRunning} />
            <Metric icon={<Scan className="h-4 w-4" />} label="Zones armed" value={String(status?.zones_armed ?? 0)} ok={(status?.zones_armed ?? 0) > 0} />
            <Metric icon={<CheckCircle2 className="h-4 w-4" />} label="Intrusions" value={String(status?.intrusion_count ?? 0)} ok={(status?.intrusion_count ?? 0) === 0} />
          </div>

          {/* Progress + counts */}
          {status && (
            <Panel>
              <div className="grid gap-4 p-4 sm:grid-cols-[1fr_auto]">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-muted">
                      <Loader2 className={`h-3.5 w-3.5 ${isRunning ? "animate-spin" : ""}`} />
                      {status.state === "running" ? "Processing…" : status.state === "completed" ? "Completed" : status.state === "stopped" ? "Stopped" : status.state === "error" ? "Error" : status.state}
                    </span>
                    <span className="font-mono text-slate-300">{status.frame_idx}/{status.total_frames} frames</span>
                  </div>
                  <ProgressBar value={status.progress} className="mt-2" />
                  {status.error && <p className="mt-2 text-xs text-red-300">{status.error}</p>}
                </div>
                <div className="flex items-baseline gap-4 text-center">
                  <Count label="People" value={status.people_count} />
                  <Count label="Vehicles" value={status.vehicle_count} />
                  <Count label="Detections" value={status.detection_count} />
                </div>
              </div>
            </Panel>
          )}

          {/* Inference settings */}
          <Panel>
            <PanelHeader title="Inference settings" subtitle="Used on the next analysis run" right={<Settings2 className="h-4 w-4 text-subtle" />} />
            <div className="grid gap-3 p-4 sm:grid-cols-4">
              <LabeledSelect label="Model input" value={String(settings.imgsz)} onChange={(v) => setSettings((s) => ({ ...s, imgsz: Number(v) }))} options={["416", "512", "640", "960"]} />
              <LabeledSelect label="Frame stride" value={String(settings.stride)} onChange={(v) => setSettings((s) => ({ ...s, stride: Number(v) }))} options={["1", "2", "3", "5"]} />
              <LabeledSelect label="Confidence" value={String(settings.confidence)} onChange={(v) => setSettings((s) => ({ ...s, confidence: Number(v) }))} options={["0.2", "0.3", "0.4", "0.5"]} />
              <label className="flex items-center gap-2 rounded-lg border border-cardline bg-[#0C1420] px-3 py-2.5 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={settings.saveVideo}
                  onChange={(e) => setSettings((s) => ({ ...s, saveVideo: e.target.checked }))}
                  className="h-4 w-4 accent-[#3B82F6]"
                />
                Save annotated video
              </label>
            </div>
          </Panel>

          {/* Live event feed */}
          <Panel>
            <PanelHeader title="Live event feed" subtitle="Real-time events from the pipeline" />
            <div className="max-h-56 space-y-1.5 overflow-y-auto p-3">
              {events.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No events yet — start an analysis to stream events here.</p>
              ) : (
                events.map((e) => (
                  <div key={e.id} className="flex items-center gap-2 rounded-lg border border-cardline/70 bg-[#0C1420] px-3 py-2 text-xs">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${e.kind === "intrusion" ? "bg-crit" : e.kind === "alert" ? "bg-warn" : "bg-accent"}`} />
                    <span className="truncate text-slate-200">{e.text}</span>
                  </div>
                ))
              )}
            </div>
          </Panel>
        </div>
      </div>

      {/* Fullscreen view */}
      {fullscreen && selected && (
        <FullscreenView
          camera={selected}
          frameUrl={frameUrl}
          status={status}
          onClose={() => setFullscreen(false)}
        />
      )}

      {/* Zone editor */}
      {zoneEditorOpen && selected && (
        <ZoneEditor
          camera={selected}
          frameUrl={frameUrl}
          onClose={() => setZoneEditorOpen(false)}
          onSaved={() => setZoneEditorOpen(false)}
        />
      )}
    </div>
  );
}

function Metric({ icon, label, value, ok }: { icon: React.ReactNode; label: string; value: string; ok: boolean }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-cardline bg-panel px-3.5 py-2.5">
      <span className={`flex h-9 w-9 items-center justify-center rounded-lg ring-1 ${ok ? "bg-ok/10 text-emerald-300 ring-ok/20" : "bg-[#1A2230] text-slate-400 ring-cardline"}`}>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">{label}</p>
        <p className="truncate text-sm font-semibold capitalize text-slate-100">{value}</p>
      </div>
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="text-center">
      <p className="font-display text-xl font-bold tabular-nums text-slate-100">{value}</p>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">{label}</p>
    </div>
  );
}

function LabeledSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">{label}</span>
      <select className="input py-2" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
    </label>
  );
}

function FullscreenView({
  camera,
  frameUrl,
  status,
  onClose,
}: {
  camera: CameraOut;
  frameUrl: string | null;
  status: AnalysisStatus | null;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/95" onClick={onClose}>
      <div className="absolute left-4 top-4 flex items-center gap-2 rounded-lg bg-black/70 px-3 py-2 backdrop-blur">
        <span className="font-display text-sm font-semibold text-slate-100">{camera.name}</span>
        <StatusBadge status={status?.state ?? camera.status} />
      </div>
      <div className="absolute right-4 top-4 flex gap-2">
        {status?.state === "running" && <span className="rounded-lg bg-crit/20 px-2 py-1 font-mono text-xs text-red-300 ring-1 ring-crit/40">REC</span>}
        <button onClick={onClose} className="rounded-lg bg-black/70 p-2 text-slate-300 backdrop-blur hover:bg-black/90 focus-ring">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="flex h-full items-center justify-center p-20" onClick={(e) => e.stopPropagation()}>
        {frameUrl ? (
          <img src={frameUrl} alt="Fullscreen live feed" className="max-h-full max-w-full object-contain" />
        ) : (
          <p className="text-slate-500">No frame available</p>
        )}
      </div>
      {status && (
        <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-center gap-4 rounded-xl bg-black/70 px-4 py-2.5 backdrop-blur">
          <span className="font-mono text-xs text-slate-300">{status.frame_idx}/{status.total_frames}</span>
          <span className="font-mono text-xs text-emerald-300">{fpsFromStatus(status).toFixed(1)} fps</span>
          <span className="text-xs text-slate-400">{status.people_count} people</span>
          <span className="text-xs text-slate-400">{status.vehicle_count} vehicles</span>
          <span className="text-xs text-slate-400">{status.intrusion_count} intrusions</span>
        </div>
      )}
    </div>
  );
}

function ZoneEditor({
  camera,
  frameUrl,
  onClose,
  onSaved,
}: {
  camera: CameraOut;
  frameUrl: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [zones, setZones] = useState<ZoneOut[]>([]);
  const [points, setPoints] = useState<[number, number][]>([]);
  const [name, setName] = useState("Restricted Zone");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgKey, setImgKey] = useState(0);

  const refreshZones = useCallback(async () => {
    try {
      setZones(await api.zones(camera.id));
    } catch {
      /* ignore */
    }
  }, [camera.id]);

  useEffect(() => {
    refreshZones();
  }, [refreshZones]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setPoints((p) => [...p, [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]]);
  };

  const save = async () => {
    if (points.length < 3) return setError("Draw at least 3 points");
    setBusy(true);
    try {
      await api.createZone({ camera_id: camera.id, name: name.trim() || "Restricted Zone", points });
      setPoints([]);
      setError(null);
      await refreshZones();
      onSaved();
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    try {
      await api.deleteZone(id);
      await refreshZones();
    } catch {
      /* ignore */
    }
  };

  const area = useMemo(() => {
    if (points.length < 3) return 0;
    let a = 0;
    for (let i = 0; i < points.length; i++) {
      const j = (i + 1) % points.length;
      a += points[i][0] * points[j][1] - points[j][0] * points[i][1];
    }
    return Math.abs(a / 2);
  }, [points]);

  return (
    <Modal open wide onClose={onClose} title={`Zone editor — ${camera.name}`}>
      <div className="space-y-4 p-5">
        <div className="overflow-hidden rounded-xl border border-cardline bg-black">
          {frameUrl ? (
            <div
              className="relative cursor-crosshair"
              onClick={handleClick}
              style={{ aspectRatio: "16 / 9" }}
            >
              <img src={frameUrl} key={imgKey} alt="Zone editor frame" className="h-full w-full object-contain" />
              {/* existing zones (dim) */}
              <svg className="pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 56.25">
                {zones.map((z) => (
                  <polygon
                    key={z.id}
                    points={z.points.map(([x, y]) => `${x * 100},${y * 56.25}`).join(" ")}
                    fill="rgba(45,165,255,0.12)"
                    stroke="rgba(45,165,255,0.7)"
                    strokeWidth="0.4"
                  />
                ))}
                {points.length > 0 && (
                  <polygon
                    points={points.map(([x, y]) => `${x * 100},${y * 56.25}`).join(" ")}
                    fill="rgba(239,68,68,0.15)"
                    stroke="#EF4444"
                    strokeWidth="0.6"
                  />
                )}
                {points.map(([x, y], i) => (
                  <circle key={i} cx={x * 100} cy={y * 56.25} r="0.9" fill="#F43F5E" />
                ))}
              </svg>
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center text-center text-sm text-slate-500">
              Start an analysis first to view the frame for drawing zones
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">Zone name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Buffer zone" />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">Points</span>
            <input className="input" readOnly value={`${points.length}`} placeholder="0" />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">Area</span>
            <input className="input" readOnly value={area > 0 ? `${(area * 100).toFixed(1)}%` : "—"} placeholder="—" />
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-crit/30 bg-crit/10 px-3 py-2 text-xs text-red-200">{error}</div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-cardline pt-4">
          <button onClick={() => setPoints([])} disabled={points.length === 0} className="btn btn-ghost">
            Clear points
          </button>
          <button onClick={save} disabled={busy} className="btn btn-primary">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Save restricted zone
          </button>
        </div>

        <div>
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">Configured zones</p>
          <div className="max-h-48 space-y-2 overflow-y-auto">
            {zones.length === 0 && <p className="text-xs text-slate-500">No zones configured yet.</p>}
            {zones.map((z) => (
              <div key={z.id} className="flex items-center gap-2 rounded-lg border border-cardline bg-[#0C1420] px-3 py-2">
                <span className={`h-1.5 w-1.5 rounded-full ${z.enabled ? "bg-ok" : "bg-slate-500"}`} />
                <span className="flex-1 truncate text-sm text-slate-200">{z.name}</span>
                <span className="text-[10px] text-muted">{z.points.length} pts</span>
                <button onClick={() => remove(z.id)} className="rounded p-1.5 text-slate-500 hover:bg-crit/20 hover:text-red-300" title="Delete zone">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
