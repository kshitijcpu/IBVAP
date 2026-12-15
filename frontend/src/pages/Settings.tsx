import { useEffect, useState } from "react";
import { Settings as SettingsIcon, Save, RefreshCw, Info, AlertTriangle } from "lucide-react";
import { api, ApiError } from "../api/client";
import { Panel, PanelHeader } from "../components/Panel";
import { Skeleton } from "../components/EmptyState";
import { useAuth } from "../context/AuthContext";

interface SettingsForm {
  default_imgsz: number;
  default_stride: number;
  default_confidence: number;
  max_upload_mb: number;
  night_start_hour: number;
  night_end_hour: number;
  save_annotated_video: boolean;
  max_active_pipelines: number;
}

export function Settings() {
  const { isAdmin, canWrite, user } = useAuth();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [modelInfo, setModelInfo] = useState<Record<string, unknown> | null>(null);
  const [storage, setStorage] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.settings();
        setForm(data.settings as SettingsForm);
        setModelInfo((data.model_info ?? null) as Record<string, unknown> | null);
        setStorage((data.storage ?? null) as Record<string, unknown> | null);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Failed to load settings");
      }
    })();
  }, []);

  const save = async () => {
    if (!form) return;
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      await api.updateSettings(form as unknown as Record<string, unknown>);
      setOk("Settings saved.");
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const update = (key: keyof SettingsForm, value: number | boolean) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-100">Settings</h2>
        <p className="mt-0.5 text-sm text-muted">Platform and inference configuration — admin only for writes</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-crit/30 bg-crit/10 px-4 py-2.5 text-sm text-red-100">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}
      {ok && (
        <div className="rounded-lg border border-ok/30 bg-ok/10 px-4 py-2.5 text-sm text-emerald-100">{ok}</div>
      )}

      {!form ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
          <Panel>
            <PanelHeader title="Inference & pipeline" subtitle="Defaults applied to new analysis runs" right={<SettingsIcon className="h-4 w-4 text-subtle" />} />
            <div className="space-y-4 p-5">
              <NumField label="Default model input size" value={form.default_imgsz} onChange={(v) => update("default_imgsz", v)} hint="Pixels (160–1280). Lower = faster." />
              <NumField label="Frame stride" value={form.default_stride} onChange={(v) => update("default_stride", v)} hint="Process every Nth frame. 1 = every frame." />
              <NumField label="Confidence threshold" value={form.default_confidence} onChange={(v) => update("default_confidence", v)} step={0.05} min={0.05} max={0.95} hint="Minimum box confidence." />
              <NumField label="Max active pipelines" value={form.max_active_pipelines} onChange={(v) => update("max_active_pipelines", v)} min={1} max={4} hint="Concurrent CPU-bound runs." />
              <NumField label="Night start hour" value={form.night_start_hour} onChange={(v) => update("night_start_hour", v)} min={0} max={23} />
              <NumField label="Night end hour" value={form.night_end_hour} onChange={(v) => update("night_end_hour", v)} min={0} max={23} />
              <NumField label="Max upload size (MB)" value={form.max_upload_mb} onChange={(v) => update("max_upload_mb", v)} min={1} max={1024} hint="Per-file upload limit." />
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-300">
                <input type="checkbox" checked={form.save_annotated_video} onChange={(e) => update("save_annotated_video", e.target.checked)} className="h-4 w-4 accent-[#3B82F6]" />
                Save annotated MP4 per run
              </label>
              {isAdmin ? (
                <div className="flex justify-end border-t border-cardline pt-4">
                  <button onClick={save} disabled={busy} className="btn btn-primary">
                    <Save className="h-4 w-4" /> {busy ? "Saving…" : "Save settings"}
                  </button>
                </div>
              ) : (
                <p className="rounded-lg border border-cardline bg-[#0C1420] px-3 py-2 text-xs text-muted">
                  Read-only view — settings can only be changed by an admin.
                </p>
              )}
            </div>
          </Panel>

          <div className="space-y-4">
            <Panel>
              <PanelHeader title="Model & runtime" subtitle="Detection engine" />
              <div className="space-y-3 p-5 text-sm">
                <Fact label="Model" value={String(modelInfo?.model ?? "yolo11n.pt")} />
                <Fact label="Inference" value={String(modelInfo?.cpu_only ? "CPU only" : "Auto")} />
                <Fact label="Classes" value={((modelInfo?.detection_classes as string[] | undefined) ?? []).join(", ")} />
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Storage" subtitle="Local paths" />
              <div className="space-y-3 p-5 text-xs text-muted">
                <Fact label="Uploads" value={String(storage?.upload_dir ?? "—")} mono />
                <Fact label="Snapshots" value={String(storage?.snapshot_dir ?? "—")} mono />
                <Fact label="Annotated" value={String(storage?.annotated_dir ?? "—")} mono />
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Session" subtitle="Current user" />
              <div className="space-y-2 p-5 text-sm">
                <Fact label="Username" value={user?.username ?? "—"} />
                <Fact label="Role" value={user?.role ?? "—"} />
                <div className="rounded-lg border border-cardline bg-[#0C1420] px-3 py-2 text-xs text-muted">
                  <Info className="mb-1 h-3.5 w-3.5 text-subtle" />
                  Account credentials are managed through the platform authentication configuration.
                </div>
              </div>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
  step = 1,
  min,
  max,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  hint?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted">{label}</span>
      <input
        type="number"
        className="input"
        value={value}
        step={step}
        min={min}
        max={max}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <span className="text-[11px] text-subtle">{hint}</span>}
    </label>
  );
}

function Fact({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">{label}</p>
      <p className={`mt-0.5 break-all text-sm text-slate-200 ${mono ? "font-mono text-[11px]" : ""}`}>{value}</p>
    </div>
  );
}
