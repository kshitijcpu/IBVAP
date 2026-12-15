import { useCallback, useEffect, useMemo, useState } from "react";
import { BellRing, Check, Search, X, Filter, AlertTriangle, Scan } from "lucide-react";
import { api, apiUrl, ApiError } from "../api/client";
import type { AlertOut } from "../types";
import { Panel, PanelHeader } from "../components/Panel";
import { EmptyState, Skeleton } from "../components/EmptyState";
import { Modal } from "../components/Modal";
import { StatusBadge, SeverityBadge, Dot } from "../components/StatusBadge";
import { fmtTime, timeAgo } from "../lib/format";
import { useAuth } from "../context/AuthContext";

const CATEGORIES = [
  { value: "", label: "All categories" },
  { value: "zone_entry", label: "Zone entry" },
  { value: "person_detected", label: "Person detected" },
  { value: "vehicle_detected", label: "Vehicle detected" },
  { value: "night_movement", label: "Night-time movement" },
  { value: "camera_disconnected", label: "Camera disconnected" },
];

const STATUSES = [
  { value: "", label: "All statuses" },
  { value: "open", label: "Open" },
  { value: "acknowledged", label: "Acknowledged" },
  { value: "resolved", label: "Resolved" },
];

function snapshotUrl(path?: string | null): string | null {
  if (!path) return null;
  const name = path.split(/[/\\]/).pop();
  return name ? apiUrl(`/api/snapshots/${encodeURIComponent(name)}`) : null;
}

export function Alerts() {
  const { canWrite } = useAuth();
  const [alerts, setAlerts] = useState<AlertOut[]>([]);
  const [stats, setStats] = useState<{ total: number; by_status: Record<string, number>; by_category: Record<string, number> } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [cameraId, setCameraId] = useState<number | "">("");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<AlertOut | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: number; name: string }>>([]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [list, st, cams] = await Promise.all([
        api.alerts({ category: category || undefined, status: status || undefined, camera_id: typeof cameraId === "number" ? cameraId : undefined, q: q || undefined, limit: 100 }),
        api.alertStats(),
        api.cameras(),
      ]);
      setAlerts(list);
      setStats(st);
      setCameras(cams.map((c) => ({ id: c.id, name: c.name })));
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load alerts");
    } finally {
      setLoading(false);
    }
  }, [category, status, cameraId, q]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const updateStatus = async (alert: AlertOut, newStatus: "acknowledged" | "resolved" | "open") => {
    try {
      await api.updateAlert(alert.id, { status: newStatus });
      await refresh();
      if (detail?.id === alert.id) setDetail({ ...detail, status: newStatus });
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-100">Intrusion Alerts</h2>
          <p className="mt-0.5 text-sm text-muted">Restricted-zone entries, person/vehicle detections, night movement</p>
        </div>
        <div className="flex gap-2">
          <StatChip label="Open" value={stats?.by_status?.open ?? 0} tone="warn" />
          <StatChip label="Ack." value={stats?.by_status?.acknowledged ?? 0} tone="info" />
          <StatChip label="Resolved" value={stats?.by_status?.resolved ?? 0} tone="ok" />
        </div>
      </div>

      <Panel>
        <div className="flex flex-wrap items-center gap-2 border-b border-cardline p-3">
          <Filter className="h-4 w-4 text-subtle" />
          <select className="input w-auto py-1.5 text-xs" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => (<option key={c.value} value={c.value}>{c.label}</option>))}
          </select>
          <select className="input w-auto py-1.5 text-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => (<option key={s.value} value={s.value}>{s.label}</option>))}
          </select>
          <select className="input w-auto py-1.5 text-xs" value={cameraId === "" ? "" : String(cameraId)} onChange={(e) => setCameraId(e.target.value === "" ? "" : Number(e.target.value))}>
            <option value="">All cameras</option>
            {cameras.map((c) => (<option key={c.id} value={c.id}>{c.name}</option>))}
          </select>
          <div className="relative ml-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <input
              className="input w-56 pl-9 py-1.5 text-xs"
              placeholder="Search alerts…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>

        {error && <div className="border-b border-cardline bg-warn/10 px-5 py-2 text-xs text-amber-100">Partial data: {error}</div>}

        <div className="max-h-[62vh] overflow-y-auto">
          {loading ? (
            <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
          ) : alerts.length === 0 ? (
            <EmptyState
              icon={<BellRing className="h-12 w-12" />}
              title="No alerts"
              description="No alerts match the current filters. Run an analysis with a restricted zone armed to generate events."
            />
          ) : (
            alerts.map((a) => (
              <button
                key={a.id}
                onClick={() => setDetail(a)}
                className="flex w-full items-center gap-3 border-b border-cardline/50 px-5 py-3.5 text-left transition-colors hover:bg-[#131D2E] last:border-0"
              >
                <Dot color={a.severity === "critical" || a.severity === "high" ? "crit" : a.severity === "medium" ? "warn" : "info"} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-100">{a.title}</span>
                    <StatusBadge status={a.status} />
                    <SeverityBadge severity={a.severity} />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted">{a.camera_name ?? "—"} · {CAT_LABELS[a.category] ?? a.category}</p>
                </div>
                <span className="hidden shrink-0 text-right text-[11px] text-subtle sm:block">
                  <span className="block">{timeAgo(a.created_at)}</span>
                  <span className="block text-[10px]">{fmtTime(a.created_at)}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </Panel>

      {detail && (
        <AlertDrawer
          alert={detail}
          canWrite={canWrite}
          onClose={() => setDetail(null)}
          onStatus={(s) => updateStatus(detail, s)}
        />
      )}
    </div>
  );
}

const CAT_LABELS: Record<string, string> = {
  zone_entry: "Zone entry",
  person_detected: "Person detected",
  vehicle_detected: "Vehicle detected",
  night_movement: "Night-time movement",
  camera_disconnected: "Camera disconnected",
};

function StatChip({ label, value, tone }: { label: string; value: number; tone: "warn" | "info" | "ok" }) {
  const styles = {
    warn: "border-warn/25 bg-warn/10 text-amber-200",
    info: "border-accent/25 bg-accent/10 text-blue-200",
    ok: "border-ok/25 bg-ok/10 text-emerald-200",
  }[tone];
  return (
    <div className={`rounded-lg border px-3 py-1.5 text-xs ${styles}`}>
      <span className="font-display text-base font-bold">{value}</span>
      <span className="ml-1.5 text-[10px] font-semibold uppercase tracking-wider opacity-80">{label}</span>
    </div>
  );
}

function AlertDrawer({
  alert,
  canWrite,
  onClose,
  onStatus,
}: {
  alert: AlertOut;
  canWrite: boolean;
  onClose: () => void;
  onStatus: (s: "acknowledged" | "resolved" | "open") => void;
}) {
  const imgSrc = snapshotUrl(alert.snapshot_path);
  const [imgError, setImgError] = useState(false);

  return (
    <Modal open onClose={onClose} title={alert.title} wide>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={alert.severity} />
          <StatusBadge status={alert.status} />
          <span className="badge badge-muted">{CAT_LABELS[alert.category] ?? alert.category}</span>
        </div>

        <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
          <div>
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">Snapshot</p>
            <div className="overflow-hidden rounded-xl border border-cardline bg-black">
              {imgSrc && !imgError ? (
                <img src={imgSrc} alt="Alert snapshot" className="w-full" onError={() => setImgError(true)} />
              ) : (
                <div className="flex h-52 flex-col items-center justify-center text-center text-sm text-slate-500">
                  <Scan className="h-8 w-8 text-slate-600" />
                  <p className="mt-2">No snapshot available</p>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <Detail label="Event ID" value={`#${alert.id}`} />
            <Detail label="Camera" value={alert.camera_name ?? "—"} />
            <Detail label="Category" value={CAT_LABELS[alert.category] ?? alert.category} />
            <Detail label="Severity" value={alert.severity} />
            <Detail label="Timestamp" value={fmtTime(alert.event_time)} />
            <Detail label="Description" value={alert.description ?? "—"} />
          </div>
        </div>

        {canWrite && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-cardline pt-4">
            {alert.status !== "acknowledged" && alert.status !== "resolved" && (
              <button onClick={() => onStatus("acknowledged")} className="btn btn-ghost">
                <Check className="h-4 w-4" /> Acknowledge
              </button>
            )}
            {alert.status !== "resolved" && (
              <button onClick={() => onStatus("resolved")} className="btn btn-primary">
                <Check className="h-4 w-4" /> Resolve
              </button>
            )}
            <button onClick={onClose} className="btn btn-ghost">Close</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">{label}</p>
      <p className="mt-0.5 break-words text-slate-100">{value}</p>
    </div>
  );
}
