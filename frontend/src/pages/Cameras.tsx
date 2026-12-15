import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Cctv,
  Plus,
  Upload,
  X,
  Pencil,
  Trash2,
  Power,
  PowerOff,
  Play,
  Loader2,
  FolderOpen,
  Video,
  Info,
  Film,
  AlertTriangle,
  Images,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import type { CameraOut, VideoFileOut, AnalysisStatus } from "../types";
import { Panel, PanelHeader } from "../components/Panel";
import { EmptyState, Skeleton } from "../components/EmptyState";
import { Modal } from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";
import { fmtBytes, fmtDuration, fmtTime } from "../lib/format";
import { useAuth } from "../context/AuthContext";

export function Cameras() {
  const { canWrite, user } = useAuth();
  const navigate = useNavigate();
  const [cameras, setCameras] = useState<CameraOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cameraModal, setCameraModal] = useState<{ mode: "create" } | { mode: "edit"; camera: CameraOut } | null>(null);
  const [uploadModal, setUploadModal] = useState<CameraOut | null>(null);
  const [previewModal, setPreviewModal] = useState<CameraOut | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      setCameras(await api.cameras());
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load cameras");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const showToast = (kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4000);
  };

  const seedSample = async () => {
    setBusy("sample");
    try {
      await api.seedSample("Sample CCTV — Highway Overpass", "Test Highway Overpass");
      showToast("ok", "Sample CCTV footage loaded and registered.");
      await refresh();
    } catch (e: unknown) {
      showToast("err", e instanceof ApiError ? e.message : "Could not load sample footage");
    } finally {
      setBusy(null);
    }
  };

  const connect = async (cam: CameraOut) => {
    setBusy(`conn-${cam.id}`);
    try {
      const res = await api.connectCamera(cam.id);
      showToast(res.status === "online" ? "ok" : "err", `${res.message}: camera ${cam.name}`);
      await refresh();
    } catch (e: unknown) {
      showToast("err", e instanceof ApiError ? e.message : "Connect failed");
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async (cam: CameraOut) => {
    setBusy(`disc-${cam.id}`);
    try {
      await api.disconnectCamera(cam.id);
      showToast("ok", `Camera ${cam.name} disconnected.`);
      await refresh();
    } catch (e: unknown) {
      showToast("err", e instanceof ApiError ? e.message : "Disconnect failed");
    } finally {
      setBusy(null);
    }
  };

  const deleteCamera = async (cam: CameraOut) => {
    if (!window.confirm(`Delete camera "${cam.name}"? This removes its footage and alerts.`)) return;
    setBusy(`del-${cam.id}`);
    try {
      await api.deleteCamera(cam.id);
      showToast("ok", `Camera ${cam.name} deleted.`);
      await refresh();
    } catch (e: unknown) {
      showToast("err", e instanceof ApiError ? e.message : "Delete failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className={`fixed right-5 top-5 z-50 max-w-sm rounded-xl border px-4 py-3 text-sm shadow-2xl ${toast.kind === "ok" ? "border-ok/30 bg-[#0D2117] text-emerald-100" : "border-crit/30 bg-[#2A0F12] text-red-100"}`}>
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${toast.kind === "ok" ? "bg-ok" : "bg-crit"}`} />
            {toast.text}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-100">Camera Management</h2>
          <p className="mt-0.5 text-sm text-muted">
            {cameras.length} registered · {cameras.filter((c) => c.status === "online").length} online
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <button onClick={seedSample} disabled={busy === "sample"} className="btn btn-ghost text-xs">
              {busy === "sample" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Images className="h-4 w-4" />}
              Load sample CCTV
            </button>
          )}
          {canWrite && (
            <button onClick={() => setCameraModal({ mode: "create" })} className="btn btn-primary">
              <Plus className="h-4 w-4" /> Add camera
            </button>
          )}
        </div>
      </div>

      {error && !loading && <Banner kind="warn" text={error} />}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : cameras.length === 0 ? (
        <Panel>
          <EmptyState
            icon={<Cctv className="h-12 w-12" />}
            title="No cameras registered"
            description="Add a camera and upload recorded CCTV footage, or load bundled reference footage."
            action={
              <div className="flex gap-2">
                <button onClick={() => setCameraModal({ mode: "create" })} className="btn btn-primary">
                  <Plus className="h-4 w-4" /> Add camera
                </button>
                <button onClick={seedSample} disabled={busy === "sample"} className="btn btn-ghost">
                  <Images className="h-4 w-4" /> Load sample CCTV
                </button>
              </div>
            }
          />
        </Panel>
      ) : (
        <div className="space-y-3">
          {cameras.map((cam) => (
            <CameraRow
              key={cam.id}
              cam={cam}
              busy={busy}
              canWrite={canWrite}
              onPreview={() => setPreviewModal(cam)}
              onUpload={() => setUploadModal(cam)}
              onEdit={() => setCameraModal({ mode: "edit", camera: cam })}
              onDelete={() => deleteCamera(cam)}
              onConnect={() => connect(cam)}
              onDisconnect={() => disconnect(cam)}
              onNavigateLive={() => navigate("/live")}
            />
          ))}
        </div>
      )}

      {cameraModal && (
        <CameraDialog
          mode={cameraModal.mode}
          camera={cameraModal.mode === "edit" ? cameraModal.camera : null}
          onClose={() => setCameraModal(null)}
          onSaved={async () => {
            setCameraModal(null);
            await refresh();
            showToast("ok", "Camera saved.");
          }}
          onError={(msg) => showToast("err", msg)}
        />
      )}

      {uploadModal && (
        <UploadDialog
          camera={uploadModal}
          onClose={() => setUploadModal(null)}
          onUploaded={async () => {
            setUploadModal(null);
            await refresh();
            showToast("ok", "Footage uploaded and attached.");
          }}
          onError={(msg) => showToast("err", msg)}
        />
      )}

      {previewModal && (
        <PreviewDialog
          camera={previewModal}
          onClose={() => setPreviewModal(null)}
          onAnalysis={async () => {
            setPreviewModal(null);
            navigate("/live");
          }}
        />
      )}
    </div>
  );
}

function Banner({ kind, text }: { kind: "warn" | "ok"; text: string }) {
  const styles = kind === "warn"
    ? "border-warn/30 bg-warn/10 text-amber-100"
    : "border-ok/30 bg-ok/10 text-emerald-100";
  return (
    <div className={`flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm ${styles}`}>
      <AlertTriangle className="h-4 w-4 shrink-0" />
      {text}
    </div>
  );
}

function CameraRow({
  cam,
  busy,
  canWrite,
  onPreview,
  onUpload,
  onEdit,
  onDelete,
  onConnect,
  onDisconnect,
  onNavigateLive,
}: {
  cam: CameraOut;
  busy: string | null;
  canWrite: boolean;
  onPreview: () => void;
  onUpload: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onNavigateLive: () => void;
}) {
  const [videos, setVideos] = useState<VideoFileOut[]>([]);

  useEffect(() => {
    let mounted = true;
    api.cameraVideos(cam.id).then((v) => mounted && setVideos(v)).catch(() => {});
    return () => {
      mounted = false;
    };
  }, [cam.id]);

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 p-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent/10 ring-1 ring-accent/20">
          <Video className="h-5 w-5 text-accent2" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate font-display text-base font-semibold text-slate-100">{cam.name}</h3>
            <StatusBadge status={cam.status} />
            <span className="badge badge-muted">{cam.stream_type === "rtsp" ? "RTSP" : "File"}</span>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted">
            {cam.location || "No location set"} · {cam.video_count} video{cam.video_count === 1 ? "" : "s"}
            {cam.last_seen_detections > 0 && ` · ${cam.last_seen_detections} detections`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={onPreview} className="btn btn-ghost px-2.5 py-1.5 text-xs">
            <Images className="h-3.5 w-3.5" /> Preview
          </button>
          <button onClick={onNavigateLive} className="btn btn-ghost px-2.5 py-1.5 text-xs">
            <Play className="h-3.5 w-3.5" /> Live
          </button>
          {canWrite && cam.stream_type === "file" && (
            <button onClick={onUpload} className="btn btn-ghost px-2.5 py-1.5 text-xs">
              <FolderOpen className="h-3.5 w-3.5" /> Upload
            </button>
          )}
          {canWrite && (cam.status === "online" ? (
            <button onClick={onDisconnect} disabled={busy === `disc-${cam.id}`} className="btn btn-ghost px-2.5 py-1.5 text-xs">
              {busy === `disc-${cam.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PowerOff className="h-3.5 w-3.5" />}
              Disconnect
            </button>
          ) : (
            <button onClick={onConnect} disabled={busy === `conn-${cam.id}`} className="btn btn-ghost px-2.5 py-1.5 text-xs">
              {busy === `conn-${cam.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
              Connect
            </button>
          ))}
          {canWrite && (
            <button onClick={onEdit} className="btn btn-ghost px-2.5 py-1.5 text-xs">
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
          )}
          {canWrite && (
            <button onClick={onDelete} disabled={busy === `del-${cam.id}`} className="btn btn-danger px-2.5 py-1.5 text-xs">
              {busy === `del-${cam.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </div>

      {videos.length > 0 && (
        <div className="border-t border-cardline bg-[#0C1420]/60 px-4 py-3">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">Footage</p>
          <div className="space-y-1.5">
            {videos.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <Film className="h-3.5 w-3.5 text-subtle" /> {v.filename}
                </span>
                <span>{fmtBytes(v.size_bytes)}</span>
                <span>{fmtDuration(v.duration_sec)}</span>
                <span>{v.width}×{v.height}</span>
                <span>{v.frame_count} fr</span>
                <span className="badge badge-muted">{v.status}</span>
                <span className="text-[10px] text-subtle">{v.analysis_run} run{v.analysis_run === 1 ? "" : "s"}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CameraDialog({
  mode,
  camera,
  onClose,
  onSaved,
  onError,
}: {
  mode: "create" | "edit";
  camera: CameraOut | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (msg: string) => void;
}) {
  const [name, setName] = useState(camera?.name ?? "");
  const [location, setLocation] = useState(camera?.location ?? "");
  const [streamType, setStreamType] = useState<"file" | "rtsp">(camera?.stream_type ?? "file");
  const [rtspUrl, setRtspUrl] = useState("");
  const [description, setDescription] = useState(camera?.description ?? "");
  const [aiEnabled, setAiEnabled] = useState(camera?.ai_enabled ?? true);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!name.trim()) return onError("Camera name is required.");
    if (streamType === "rtsp" && mode === "create" && !rtspUrl.trim()) return onError("RTSP stream URL is required for RTSP cameras.");
    setBusy(true);
    try {
      if (mode === "create") {
        await api.createCamera({
          name: name.trim(),
          location: location.trim(),
          stream_type: streamType,
          rtsp_url: streamType === "rtsp" ? rtspUrl.trim() : undefined,
          description: description.trim() || undefined,
          ai_enabled: aiEnabled,
        });
      } else if (camera) {
        await api.updateCamera(camera.id, {
          name: name.trim(),
          location: location.trim(),
          description: description.trim() || undefined,
          ai_enabled: aiEnabled,
          rtsp_url: streamType === "rtsp" && rtspUrl.trim() ? rtspUrl.trim() : undefined,
        });
      }
      onSaved();
    } catch (e: unknown) {
      onError(e instanceof ApiError ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={mode === "create" ? "Add camera" : `Edit camera — ${camera?.name}`}>
      <div className="space-y-4 p-5">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">Camera name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. North Gate Perimeter" />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">Location</label>
          <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Zone 3 — East Fence" />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">Stream type</label>
          <div className="flex gap-2">
            {(["file", "rtsp"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setStreamType(t)}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold uppercase tracking-wider transition-all ${
                  streamType === t ? "border-accent/50 bg-accent/15 text-accent2" : "border-cardline bg-[#0C1420] text-slate-400 hover:border-[#2A3A57]"
                }`}
              >
                {t === "file" ? "Uploaded MP4" : "RTSP IP camera"}
              </button>
            ))}
          </div>
        </div>
        {streamType === "rtsp" && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-muted">RTSP stream URL</label>
            <input
              className="input font-mono text-xs"
              type="password"
              value={rtspUrl}
              onChange={(e) => setRtspUrl(e.target.value)}
              placeholder={mode === "edit" ? "Leave blank to keep existing URL" : "rtsp://user:pass@host:port/stream"}
              autoComplete="off"
            />
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-subtle">
              <Info className="h-3 w-3" /> URLs are stored and used server-side only — never sent to the browser.
            </p>
          </div>
        )}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-muted">Description</label>
          <textarea className="input min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional notes" />
        </div>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-300">
          <input type="checkbox" checked={aiEnabled} onChange={(e) => setAiEnabled(e.target.checked)} className="h-4 w-4 accent-[#3B82F6]" />
          AI detection enabled
        </label>
        <div className="flex justify-end gap-2 border-t border-cardline pt-4">
          <button onClick={onClose} className="btn btn-ghost">Cancel</button>
          <button onClick={submit} disabled={busy} className="btn btn-primary">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "create" ? "Create camera" : "Save changes"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function UploadDialog({
  camera,
  onClose,
  onUploaded,
  onError,
}: {
  camera: CameraOut;
  onClose: () => void;
  onUploaded: () => void;
  onError: (msg: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (!file) return onError("Choose a video file first.");
    setBusy(true);
    try {
      await api.uploadVideo(camera.id, file);
      onUploaded();
    } catch (e: unknown) {
      onError(e instanceof ApiError ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={`Upload footage — ${camera.name}`}>
      <div className="space-y-4 p-5">
        <div
          className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-cardline bg-[#0C1420] px-6 py-10 text-center transition-colors hover:border-accent/50 hover:bg-accent/5"
          onClick={() => inputRef.current?.click()}
        >
          <Upload className="h-8 w-8 text-slate-500" />
          <p className="mt-3 text-sm font-medium text-slate-300">
            {file ? file.name : "Click to choose a CCTV footage file"}
          </p>
          <p className="mt-1 text-xs text-muted">MP4 · AVI · MOV · MKV — max 500 MB</p>
          <input
            ref={inputRef}
            type="file"
            accept=".mp4,.avi,.mov,.mkv,.webm"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>
        {file && (
          <div className="flex items-center gap-2 rounded-lg border border-cardline bg-[#0C1420] px-3 py-2 text-xs text-muted">
            <Film className="h-4 w-4" /> {file.name} · {fmtBytes(file.size)}
          </div>
        )}
        <div className="flex justify-end gap-2 border-t border-cardline pt-4">
          <button onClick={onClose} className="btn btn-ghost">Cancel</button>
          <button onClick={submit} disabled={busy || !file} className="btn btn-primary">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? "Uploading…" : "Upload footage"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function PreviewDialog({
  camera,
  onClose,
  onAnalysis,
}: {
  camera: CameraOut;
  onClose: () => void;
  onAnalysis: () => void;
}) {
  const [status, setStatus] = useState<AnalysisStatus | null>(null);
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const [frameError, setFrameError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        setStatus(await api.analysisStatus(camera.id));
      } catch {
        /* ignore */
      }
      try {
        const token = localStorage.getItem("ibvap_token");
        const url = api.cameraFrameUrl(camera.id);
        const res = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (res.ok) {
          const blob = await res.blob();
          if (mounted) setFrameUrl(URL.createObjectURL(blob));
        } else {
          setFrameError("No frames yet — start analysis to generate frames");
        }
      } catch {
        setFrameError("No frames yet — start analysis to generate frames");
      }
    };
    load();
    const id = setInterval(load, 5000);
    return () => {
      mounted = false;
      clearInterval(id);
      if (frameUrl) URL.revokeObjectURL(frameUrl);
    };
  }, [camera.id]);

  return (
    <Modal open wide onClose={onClose} title={`Preview — ${camera.name}`}>
      <div className="space-y-4 p-5">
        <div className="overflow-hidden rounded-xl border border-cardline bg-black">
          {frameUrl ? (
            <img src={frameUrl} alt="Camera preview" className="w-full" />
          ) : (
            <div className="flex h-64 flex-col items-center justify-center text-center">
              <Images className="h-10 w-10 text-slate-600" />
              <p className="mt-2 text-sm text-slate-400">{frameError ?? "No frames yet"}</p>
            </div>
          )}
        </div>
        {status && (
          <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <Stat label="State" value={status.state} />
            <Stat label="Progress" value={`${Math.round((status.progress ?? 0) * 100)}%`} />
            <Stat label="Detections" value={String(status.detection_count ?? 0)} />
            <Stat label="Intrusions" value={String(status.intrusion_count ?? 0)} />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="btn btn-ghost">Close</button>
          <button onClick={onAnalysis} className="btn btn-primary">
            <Play className="h-4 w-4" /> Open live monitoring
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-cardline bg-[#0C1420] px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">{label}</p>
      <p className="mt-0.5 text-sm font-semibold text-slate-100">{value}</p>
    </div>
  );
}
