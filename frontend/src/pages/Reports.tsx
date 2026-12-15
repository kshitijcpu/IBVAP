import { useCallback, useEffect, useState } from "react";
import { FileBarChart, Download, FileText, FileSpreadsheet, CalendarRange, Loader2 } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { ReportSummary } from "../types";
import { Panel, PanelHeader } from "../components/Panel";
import { Skeleton } from "../components/EmptyState";
import { StatCard } from "../components/StatCard";

export function Reports() {
  const [days, setDays] = useState(7);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setSummary(await api.reportSummary(days));
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load report");
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const downloadCsv = async (kind: "alerts" | "incidents") => {
    setBusy(kind);
    try {
      const blob = kind === "alerts" ? await api.alertsCsv(days) : await api.incidentsCsv(days);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ibvap_${kind}_${days}d.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: unknown) {
      setError(e instanceof ApiError ? e.message : "Download failed");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-100">Reports</h2>
          <p className="mt-0.5 text-sm text-muted">Summary and CSV exports generated from database records</p>
        </div>
        <div className="flex items-center gap-2">
          <CalendarRange className="h-4 w-4 text-subtle" />
          {[7, 14, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${
                days === d ? "border-accent/50 bg-accent/15 text-accent2" : "border-cardline bg-[#0C1420] text-slate-400 hover:border-[#2A3A57]"
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-warn/30 bg-warn/10 px-4 py-2.5 text-sm text-amber-100">{error}</div>
      )}

      {loading && !summary ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
      ) : summary ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Cameras" value={summary.cameras_total} accent="info" hint={`${summary.cameras_online} online`} />
            <StatCard label="Alerts" value={summary.alerts_total} accent="warn" hint={`${summary.alerts_open} open`} />
            <StatCard label="Incidents" value={summary.incidents_total} accent="crit" hint={`${summary.incidents_open} open`} />
            <StatCard label="Detection events" value={summary.detection_events} accent="ok" />
            <StatCard label="Zones active" value={summary.zones_active} accent="muted" />
            <StatCard label="Period" value={`${summary.period_days} days`} accent="muted" hint={`Generated ${new Date(summary.generated_at).toLocaleString()}`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel>
              <PanelHeader title="Event export — Alerts" subtitle={`CSV export · last ${days} days`} />
              <div className="space-y-3 p-5">
                <p className="text-sm text-muted">
                  Download a CSV of alerts created in the selected period, including severity, camera and event time.
                </p>
                <button onClick={() => downloadCsv("alerts")} disabled={busy === "alerts"} className="btn btn-primary">
                  {busy === "alerts" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  Download alerts CSV
                </button>
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Event export — Incidents" subtitle={`CSV export · last ${days} days`} />
              <div className="space-y-3 p-5">
                <p className="text-sm text-muted">
                  Download a CSV of incidents created in the selected period, including status and detection/resolution times.
                </p>
                <button onClick={() => downloadCsv("incidents")} disabled={busy === "incidents"} className="btn btn-primary">
                  {busy === "incidents" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  Download incidents CSV
                </button>
              </div>
            </Panel>
          </div>

          <Panel>
            <PanelHeader title="Quick facts" subtitle="Report covers persisted records only" />
            <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <Fact label="Alerts per camera" value={camerasPerLabel(summary.alerts_total, summary.cameras_total)} />
              <Fact label="Incident closure rate" value={incClosureRate(summary.incidents_total, summary.incidents_open)} />
              <Fact label="Detection events / day" value={(summary.detection_events / Math.max(1, days)).toFixed(1)} />
              <Fact label="Zone coverage" value={`${summary.zones_active} active zone${summary.zones_active === 1 ? "" : "s"}`} />
            </div>
          </Panel>
        </>
      ) : null}
    </div>
  );
}

function camerasPerLabel(alerts: number, cameras: number): string {
  if (cameras === 0) return "—";
  return (alerts / cameras).toFixed(1);
}

function incClosureRate(total: number, open: number): string {
  if (total === 0) return "—";
  return `${Math.round(((total - open) / total) * 100)}%`;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-cardline bg-[#0C1420] px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-subtle">{label}</p>
      <p className="mt-1 font-display text-lg font-bold text-slate-100">{value}</p>
    </div>
  );
}
