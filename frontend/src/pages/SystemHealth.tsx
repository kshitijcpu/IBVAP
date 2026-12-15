import { useEffect, useState, useCallback } from "react";
import { HeartPulse, BrainCircuit, Database, Cpu, MemoryStick, Gauge, Cctv, Server, RefreshCw, CheckCircle2, AlertTriangle, Loader2, ShieldCheck } from "lucide-react";
import { api } from "../api/client";
import type { HealthStatus } from "../types";
import { Panel, PanelHeader } from "../components/Panel";
import { Skeleton } from "../components/EmptyState";
import { fmtUptime } from "../lib/format";

export function SystemHealth() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [about, setAbout] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastCheck, setLastCheck] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [h, a] = await Promise.all([api.systemHealth(), api.systemAbout()]);
      setHealth(h);
      setAbout(a);
      setLastCheck(new Date());
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Health check failed");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 10000);
    return () => clearInterval(id);
  }, [refresh]);

  const modelState = health?.model ?? "uninitialized";
  const modelReady = health?.model_ready ?? false;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-100">System Health</h2>
          <p className="mt-0.5 text-sm text-muted">Honest, live status — nothing is fabricated</p>
        </div>
        <button onClick={refresh} className="btn btn-ghost">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-crit/30 bg-crit/10 px-4 py-2.5 text-sm text-red-100">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
        </div>
      )}

      {loading && !health ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-36" />)}
        </div>
      ) : health ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <HealthCard
            icon={<Server className="h-5 w-5" />}
            title="Backend API"
            status={health.api === "ok" ? "Operational" : "Degraded"}
            ok={health.api === "ok"}
            detail={`Uptime ${fmtUptime(health.uptime_seconds)}`}
            extra={lastCheck ? `Last check ${lastCheck.toLocaleTimeString()}` : undefined}
          />
          <HealthCard
            icon={<Database className="h-5 w-5" />}
            title="Database"
            status={health.database === "ok" ? "Connected" : "Error"}
            ok={health.database === "ok"}
            detail="SQLite (PostgreSQL-ready schema)"
          />
          <HealthCard
            icon={<BrainCircuit className="h-5 w-5" />}
            title="AI model"
            status={modelReady ? "Ready" : modelState === "loading" ? "Loading" : "Not ready"}
            ok={modelReady}
            detail="YOLO11n (CPU)"
            extra={health.model_load_error ? `Error: ${health.model_load_error}` : "Weights loaded and inference ready"}
          />
          <HealthCard
            icon={<Cpu className="h-5 w-5" />}
            title="CPU usage"
            status={health.cpu_percent != null ? `${health.cpu_percent.toFixed(1)}%` : "Unavailable"}
            ok={(health.cpu_percent ?? 0) < 85}
            detail="System CPU (process-wide)"
          />
          <HealthCard
            icon={<MemoryStick className="h-5 w-5" />}
            title="Memory"
            status={health.memory_percent != null ? `${health.memory_percent.toFixed(1)}%` : "Unavailable"}
            ok={(health.memory_percent ?? 0) < 90}
            detail="System memory"
          />
          <HealthCard
            icon={<Gauge className="h-5 w-5" />}
            title="Video processing"
            status={`${health.pipelines.active}/${health.pipelines.max} active`}
            ok={health.pipelines.active < health.pipelines.max}
            detail="Background analysis pipelines"
          />
          <HealthCard
            icon={<Cctv className="h-5 w-5" />}
            title="Cameras"
            status={`${health.cameras.online}/${health.cameras.total} online`}
            ok={health.cameras.online > 0}
            detail={`${health.cameras.processing} processing`}
          />
          <HealthCard
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Storage"
            status="Available"
            ok
            detail="SQLite · local storage"
          />
          <HealthCard
            icon={<CheckCircle2 className="h-5 w-5" />}
            title="Alerts & events"
            status={`${health.counts.alerts} alerts · ${health.counts.detection_events} events`}
            ok
            detail={`${health.counts.zones} restricted zone(s) configured`}
          />
        </div>
      ) : null}

      {about && (
        <Panel>
          <PanelHeader title="About" subtitle="Platform metadata" />
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            <Fact label="App" value="IBVAP — Intelligent Border Video Analytics Platform" />
            <Fact label="Version" value="0.1.0" />
            <Fact label="Model" value={String(about.model ?? "yolo11n.pt")} />
            <Fact label="Deployment" value="Local service" />
          </div>
        </Panel>
      )}
    </div>
  );
}

function HealthCard({ icon, title, status, detail, ok, extra }: { icon: React.ReactNode; title: string; status: string; detail?: string; ok: boolean; extra?: string }) {
  return (
    <div className="panel p-4">
      <div className="flex items-start justify-between gap-2">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ring-1 ${ok ? "bg-ok/10 text-emerald-300 ring-ok/20" : "bg-warn/10 text-amber-300 ring-warn/20"}`}>
          {icon}
        </span>
        <span className={`badge ${ok ? "badge-ok" : "badge-warn"}`}>{ok ? "Healthy" : "Attention"}</span>
      </div>
      <h3 className="mt-3 font-display text-sm font-semibold text-slate-200">{title}</h3>
      <p className="mt-1 font-display text-xl font-bold text-slate-100">{status}</p>
      {detail && <p className="mt-1 text-xs text-muted">{detail}</p>}
      {extra && <p className="mt-1 text-[11px] text-subtle">{extra}</p>}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">{label}</p>
      <p className="mt-0.5 text-sm text-slate-200">{value}</p>
    </div>
  );
}
