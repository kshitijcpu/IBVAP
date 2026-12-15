import { useCallback, useEffect, useState } from "react";
import { FileWarning, Check, Search, Filter, PlayCircle } from "lucide-react";
import { api, apiUrl, ApiError } from "../api/client";
import type { IncidentOut } from "../types";
import { Panel, PanelHeader } from "../components/Panel";
import { EmptyState, Skeleton } from "../components/EmptyState";
import { Modal } from "../components/Modal";
import { StatusBadge, SeverityBadge } from "../components/StatusBadge";
import { fmtTime, timeAgo, shortId } from "../lib/format";
import { useAuth } from "../context/AuthContext";

function snapshotUrl(path?: string | null): string | null {
  if (!path) return null;
  const name = path.split(/[/\\]/).pop();
  return name ? apiUrl(`/api/snapshots/${encodeURIComponent(name)}`) : null;
}

export function Incidents() {
  const { canWrite } = useAuth();
  const [incidents, setIncidents] = useState<IncidentOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<IncidentOut | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [busyNote, setBusyNote] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setIncidents(await api.incidents({ status: status || undefined, type: type || undefined, q: q || undefined, limit: 100 }));
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load incidents");
    } finally {
      setLoading(false);
    }
  }, [status, type, q]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const resolve = async (inc: IncidentOut, notes: string) => {
    setBusyNote(true);
    try {
      await api.updateIncident(inc.id, { status: "resolved", resolution_notes: notes });
      await refresh();
      if (detail?.id === inc.id) setDetail({ ...inc, status: "resolved", resolution_notes: notes });
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : "Update failed");
    } finally {
      setBusyNote(false);
    }
  };

  const investigating = async (inc: IncidentOut) => {
    try {
      await api.updateIncident(inc.id, { status: "investigating" });
      await refresh();
      if (detail?.id === inc.id) setDetail({ ...inc, status: "investigating" });
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-semibold text-slate-100">Incident Management</h2>
        <p className="mt-0.5 text-sm text-muted">Persistent records of recorded intrusions and events</p>
      </div>

      <Panel>
        <div className="flex flex-wrap items-center gap-2 border-b border-cardline p-3">
          <Filter className="h-4 w-4 text-subtle" />
          <select className="input w-auto py-1.5 text-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="investigating">Investigating</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
          <select className="input w-auto py-1.5 text-xs" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            <option value="zone_entry">Zone entry</option>
            <option value="camera_disconnected">Camera disconnected</option>
          </select>
          <div className="relative ml-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <input
              className="input w-56 pl-9 py-1.5 text-xs"
              placeholder="Search incidents…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>

        {error && <div className="border-b border-cardline bg-warn/10 px-5 py-2 text-xs text-amber-100">{error}</div>}

        <div className="max-h-[62vh] overflow-y-auto">
          {loading ? (
            <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20" />)}</div>
          ) : incidents.length === 0 ? (
            <EmptyState
              icon={<FileWarning className="h-12 w-12" />}
              title="No incidents recorded"
              description="Incidents are created automatically from zone intrusions and movement events."
            />
          ) : (
            incidents.map((inc) => (
              <button
                key={inc.id}
                onClick={() => { setDetail(inc); setResolutionNotes(inc.resolution_notes ?? ""); }}
                className="flex w-full items-center gap-3 border-b border-cardline/50 px-5 py-4 text-left transition-colors hover:bg-[#131D2E] last:border-0"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-crit/10 text-crit ring-1 ring-crit/25">
                  <FileWarning className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-100">{inc.title}</span>
                    <StatusBadge status={inc.status} />
                    <SeverityBadge severity={inc.priority} />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {shortId(inc.id)} · {inc.camera_name ?? "—"} · {fmtTime(inc.detected_at)}
                  </p>
                </div>
                <span className="hidden shrink-0 text-[11px] text-subtle sm:block">{timeAgo(inc.detected_at)}</span>
              </button>
            ))
          )}
        </div>
      </Panel>

      {detail && (
        <Modal open onClose={() => setDetail(null)} title={detail.title} wide>
          <div className="space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={detail.status} />
              <SeverityBadge severity={detail.priority} />
              <span className="badge badge-muted">{shortId(detail.id)}</span>
            </div>

            <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">Snapshot</p>
                <div className="overflow-hidden rounded-xl border border-cardline bg-black">
                  {snapshotUrl(detail.snapshot_path) ? (
                    <img src={snapshotUrl(detail.snapshot_path)!} alt="Incident snapshot" className="w-full" />
                  ) : (
                    <div className="flex h-44 items-center justify-center text-sm text-slate-500">No snapshot available</div>
                  )}
                </div>
              </div>
              <div className="space-y-3 text-sm">
                <Detail label="Type" value={detail.incident_type} />
                <Detail label="Camera" value={detail.camera_name ?? "—"} />
                <Detail label="Detected" value={fmtTime(detail.detected_at)} />
                <Detail label="Description" value={detail.description ?? "—"} />
                <Detail label="Resolved" value={detail.resolved_at ? fmtTime(detail.resolved_at) : "—"} />
              </div>
            </div>

            {canWrite && (
              <div className="space-y-3 border-t border-cardline pt-4">
                <label className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">Resolution notes</label>
                <textarea
                  className="input min-h-20 text-xs"
                  value={resolutionNotes}
                  onChange={(e) => setResolutionNotes(e.target.value)}
                  placeholder="Add notes about what happened and the response…"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  {detail.status === "open" && (
                    <button onClick={() => investigating(detail)} className="btn btn-ghost">Mark investigating</button>
                  )}
                  {detail.status !== "resolved" && detail.status !== "closed" && (
                    <button onClick={() => resolve(detail, resolutionNotes)} disabled={busyNote} className="btn btn-primary">
                      <Check className="h-4 w-4" /> {busyNote ? "Saving…" : "Resolve incident"}
                    </button>
                  )}
                  <button onClick={() => setDetail(null)} className="btn btn-ghost">Close</button>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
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
