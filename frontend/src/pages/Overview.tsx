import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  Cctv,
  Video,
  Activity,
  FileWarning,
  Users,
  Car,
  ArrowRight,
  BrainCircuit,
  Database,
  Cpu,
  MemoryStick,
  Gauge,
  ShieldCheck,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { api } from "../api/client";
import type { Overview, CameraOut, IncidentOut, TrendReport, HealthStatus } from "../types";
import { StatCard } from "../components/StatCard";
import { Panel, PanelHeader } from "../components/Panel";
import { Skeleton } from "../components/EmptyState";
import { SeverityBadge, StatusBadge, Dot } from "../components/StatusBadge";
import { fmtUptime, timeAgo, fmtTime } from "../lib/format";

const ACCENT = "#3B82F6";
const OK = "#22C55E";
const WARN = "#F59E0B";
const CRIT = "#EF4444";

export function Overview() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [cameras, setCameras] = useState<CameraOut[]>([]);
  const [incidents, setIncidents] = useState<IncidentOut[]>([]);
  const [trends, setTrends] = useState<TrendReport | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [ov, cams, inc, tr, hl] = await Promise.all([
        api.overview(),
        api.cameras(),
        api.incidents({ limit: 6 }),
        api.trends(7),
        api.systemHealth(),
      ]);
      setOverview(ov);
      setCameras(cams);
      setIncidents(inc);
      setTrends(tr);
      setHealth(hl);
      setLastRefresh(new Date());
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 10000);
    return () => clearInterval(id);
  }, [refresh]);

  if (loading && !overview) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[76px]" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  const totalCams = overview?.total_cameras ?? 0;
  const online = overview?.online_cameras ?? 0;
  const offline = overview?.offline_cameras ?? 0;
  const modelReady = overview?.model_ready ?? false;
  const availability = [
    { name: "Online", value: online, color: OK },
    { name: "Offline", value: offline, color: CRIT },
  ].filter((x) => x.value > 0);

  return (
    <div className="space-y-4">
      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <StatCard icon={<Video className="h-5 w-5" />} label="Total Cameras" value={totalCams} accent="info" hint={`${overview?.active_pipelines ?? 0} processing`} />
        <StatCard icon={<Cctv className="h-5 w-5" />} label="Online" value={online} accent="ok" hint={`${offline} offline`} />
        <StatCard icon={<Activity className="h-5 w-5" />} label="Detections" value={overview?.detection_events_total ?? 0} accent="info" hint={`${overview?.active_detections_in_flight ?? 0} live`} />
        <StatCard icon={<FileWarning className="h-5 w-5" />} label="Incidents" value={overview?.incidents_open ?? 0} accent={overview && overview.incidents_open > 0 ? "warn" : "ok"} hint={`${overview?.incidents_total ?? 0} total`} />
        <StatCard icon={<Users className="h-5 w-5" />} label="People" value={overview?.people_detected ?? 0} accent="ok" />
        <StatCard icon={<Car className="h-5 w-5" />} label="Vehicles" value={overview?.vehicles_detected ?? 0} accent="info" />
      </div>

      {error && (
        <div className="rounded-lg border border-warn/30 bg-warn/10 px-4 py-2.5 text-sm text-amber-200">
          <span className="font-semibold">Partial data unavailable:</span> {error}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        {/* Detection activity chart */}
        <Panel className="xl:col-span-2">
          <PanelHeader
            title="Detection activity"
            subtitle="People & vehicles per day (last 7 days) — from recorded detection events"
          />
          <div className="h-64 px-4 pb-4">
            {trends ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trends.trend} margin={{ top: 10, right: 10, left: -22, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#16202F" vertical={false} />
                  <XAxis dataKey="label" stroke="#556274" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#556274" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ background: "#0E1624", border: "1px solid #1B2637", borderRadius: 10, color: "#E6EDF7", fontSize: 12 }}
                    cursor={{ fill: "rgba(59,130,246,0.08)" }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: "#8A99B0" }} />
                  <Bar dataKey="people" name="People" fill={OK} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="vehicles" name="Vehicles" fill={ACCENT} radius={[4, 4, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Skeleton className="h-full" />
            )}
          </div>
        </Panel>

        {/* Camera availability */}
        <Panel>
          <PanelHeader title="Camera availability" subtitle="Online vs offline" />
          <div className="flex h-64 items-center justify-center px-4">
            {totalCams > 0 && availability.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={availability}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="62%"
                    outerRadius="85%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    {availability.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ background: "#0E1624", border: "1px solid #1B2637", borderRadius: 10, fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11, color: "#8A99B0" }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex flex-col items-center justify-center text-center">
                <Video className="h-10 w-10 text-slate-600" />
                <p className="mt-2 text-sm text-slate-400">No cameras yet</p>
                <Link to="/cameras" className="mt-2 text-xs font-medium text-accent2 hover:underline">
                  Add a camera →
                </Link>
              </div>
            )}
            {totalCams > 0 && (
              <div className="absolute right-6 top-24 text-center">
                <p className="font-display text-3xl font-bold text-slate-100">{Math.round((online / Math.max(1, totalCams)) * 100)}%</p>
                <p className="text-[10px] uppercase tracking-widest text-muted">available</p>
              </div>
            )}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {/* Camera monitoring overview */}
        <Panel>
          <PanelHeader
            title="Camera monitoring"
            subtitle="Latest status across all registered cameras"
            right={
              <Link to="/live" className="btn btn-ghost px-2.5 py-1.5 text-xs">
                Live view <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="max-h-72 overflow-y-auto">
            {cameras.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <Cctv className="h-10 w-10 text-slate-600" />
                <p className="mt-2 text-sm text-slate-400">No cameras registered</p>
                <Link to="/cameras" className="mt-2 text-xs font-medium text-accent2 hover:underline">
                  Manage cameras →
                </Link>
              </div>
            ) : (
              cameras.slice(0, 6).map((cam) => (
                <div key={cam.id} className="flex items-center gap-3 border-b border-cardline/50 px-5 py-3 last:border-0">
                  <span className={`inline-block h-9 w-16 rounded-md ${cam.status === "online" ? "bg-accent/15" : "bg-[#1A1E26]"} ring-1 ring-cardline`} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-100">{cam.name}</p>
                    <p className="truncate text-xs text-muted">{cam.location || "—"}</p>
                  </div>
                  <StatusBadge status={cam.status} />
                  <span className="w-16 text-right text-xs text-muted">
                    {cam.last_seen_detections} det.
                  </span>
                </div>
              ))
            )}
          </div>
        </Panel>

        {/* Recent incidents */}
        <Panel>
          <PanelHeader
            title="Recent security incidents"
            subtitle="Latest recorded incidents"
            right={
              <Link to="/incidents" className="btn btn-ghost px-2.5 py-1.5 text-xs">
                All incidents <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="max-h-72 overflow-y-auto">
            {incidents.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <FileWarning className="h-10 w-10 text-slate-600" />
                <p className="mt-2 text-sm text-slate-400">No incidents recorded</p>
                <p className="mt-0.5 text-xs text-subtle">Run analysis with a zone to generate events</p>
              </div>
            ) : (
              incidents.map((inc) => (
                <div key={inc.id} className="flex items-center gap-3 border-b border-cardline/50 px-5 py-3 last:border-0">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-crit/10 text-crit ring-1 ring-crit/25">
                    <FileWarning className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-100">{inc.title}</p>
                    <p className="truncate text-xs text-muted">
                      {inc.camera_name} · {fmtTime(inc.detected_at)}
                    </p>
                  </div>
                  <SeverityBadge severity={inc.priority} />
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {/* System health indicators */}
        <Panel>
          <PanelHeader title="System health" subtitle="Live backend indicators" right={<Link to="/health" className="text-xs font-medium text-accent2 hover:underline">Details →</Link>} />
          <div className="grid grid-cols-2 gap-3 p-5">
            <HealthTile
              icon={<BrainCircuit className="h-4 w-4" />}
              label="AI model"
              value={modelReady ? "Ready" : "Not loaded"}
              ok={modelReady}
            />
            <HealthTile
              icon={<Database className="h-4 w-4" />}
              label="Database"
              value={health?.database === "ok" ? "Connected" : "Error"}
              ok={health?.database === "ok"}
            />
            <HealthTile
              icon={<Cpu className="h-4 w-4" />}
              label="CPU"
              value={health?.cpu_percent != null ? `${health.cpu_percent.toFixed(0)}%` : "—"}
              ok={(health?.cpu_percent ?? 0) < 85}
            />
            <HealthTile
              icon={<MemoryStick className="h-4 w-4" />}
              label="Memory"
              value={health?.memory_percent != null ? `${health.memory_percent.toFixed(0)}%` : "—"}
              ok={(health?.memory_percent ?? 0) < 90}
            />
            <HealthTile
              icon={<Gauge className="h-4 w-4" />}
              label="Processors"
              value={`${overview?.active_pipelines ?? 0} active`}
              ok={health ? health.pipelines.active < health.pipelines.max : true}
            />
            <HealthTile
              icon={<ShieldCheck className="h-4 w-4" />}
              label="Uptime"
              value={fmtUptime(health?.uptime_seconds ?? 0)}
              ok
            />
          </div>
        </Panel>

        {/* Recent event timeline */}
        <Panel>
          <PanelHeader title="Recent activity" subtitle="Event timeline across the platform" />
          <div className="max-h-72 space-y-0 overflow-y-auto px-5 py-3">
            {incidents.length === 0 && trends === null && (
              <p className="py-6 text-center text-xs text-slate-500">No activity yet — run an analysis to see events.</p>
            )}
            {incidents.slice(0, 6).map((inc, i) => (
              <div key={`inc-${inc.id}-${i}`} className="relative flex gap-3 pb-4 last:pb-0">
                <div className="flex flex-col items-center">
                  <Dot color={inc.priority === "high" || inc.priority === "critical" ? "crit" : "warn"} className="mt-1.5" />
                  <div className="mt-1 w-px flex-1 bg-cardline" />
                </div>
                <div className="min-w-0 pb-1">
                  <p className="text-sm font-medium text-slate-200">{inc.title}</p>
                  <p className="mt-0.5 text-xs text-muted">{inc.camera_name}</p>
                  <p className="mt-0.5 text-[11px] text-subtle">{fmtTime(inc.detected_at)} · {timeAgo(inc.detected_at)}</p>
                </div>
              </div>
            ))}
            {incidents.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">No incidents recorded yet.</p>
            )}
          </div>
          <div className="flex items-center justify-between border-t border-cardline px-5 py-3">
            <p className="text-[11px] text-muted">
              {lastRefresh ? `Updated ${timeAgo(lastRefresh.toISOString())}` : "Loading…"}
            </p>
            <button onClick={refresh} className="btn btn-ghost px-2 py-1 text-xs">Refresh</button>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function HealthTile({ icon, label, value, ok }: { icon: React.ReactNode; label: string; value: string; ok: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-cardline bg-[#0C1420] px-3 py-2.5">
      <span className={`flex h-8 w-8 items-center justify-center rounded-lg ring-1 ${ok ? "bg-ok/10 text-emerald-300 ring-ok/20" : "bg-warn/10 text-amber-300 ring-warn/20"}`}>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">{label}</p>
        <p className={`truncate text-sm font-semibold ${ok ? "text-slate-100" : "text-amber-200"}`}>{value}</p>
      </div>
    </div>
  );
}
