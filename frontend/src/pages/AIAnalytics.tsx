import { useEffect, useState, useCallback } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
} from "recharts";
import { Users, Car } from "lucide-react";
import { api } from "../api/client";
import type { TrendReport, Overview } from "../types";
import { Panel, PanelHeader } from "../components/Panel";
import { Skeleton } from "../components/EmptyState";

const OK = "#22C55E";
const ACCENT = "#3B82F6";
const WARN = "#F59E0B";
const CRIT = "#EF4444";
const PIE_COLORS = ["#3B82F6", "#22C55E", "#F59E0B", "#EF4444", "#8B5CF6", "#06B6D4"];

const CAT_LABELS: Record<string, string> = {
  zone_entry: "Zone entry",
  person_detected: "Person detected",
  vehicle_detected: "Vehicle detected",
  night_movement: "Night-time movement",
  camera_disconnected: "Camera disconnected",
};

export function AIAnalytics() {
  const [trends, setTrends] = useState<TrendReport | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [days, setDays] = useState(7);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [t, o] = await Promise.all([api.trends(days), api.overview()]);
      setTrends(t);
      setOverview(o);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const radarData = overview
    ? [
        { subject: "Cameras", v: overview.total_cameras },
        { subject: "People", v: Math.min(overview.people_detected, 100) },
        { subject: "Vehicles", v: Math.min(overview.vehicles_detected, 100) },
        { subject: "Incidents", v: Math.min(overview.incidents_open, 100) },
        { subject: "Alerts", v: Math.min(overview.alerts_open, 100) },
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-100">AI Analytics</h2>
          <p className="mt-0.5 text-sm text-muted">All numbers come from persisted detection events and alerts — nothing is simulated.</p>
        </div>
        <div className="flex items-center gap-2">
          {[7, 14, 30].map((d) => (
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

      {loading && !trends ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-80" />)}
        </div>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Person trend */}
            <Panel>
              <PanelHeader title="Person detection trend" subtitle={`People tracked per day (${days}d)`} />
              <div className="h-64 px-4 pb-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trends?.trend ?? []} margin={{ top: 10, right: 10, left: -22, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#16202F" vertical={false} />
                    <XAxis dataKey="label" stroke="#556274" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="#556274" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={{ background: "#0E1624", border: "1px solid #1B2637", borderRadius: 10, fontSize: 12 }} cursor={{ fill: "rgba(34,197,94,0.08)" }} />
                    <Bar dataKey="people" name="People" fill={OK} radius={[4, 4, 0, 0]} maxBarSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            {/* Vehicle trend */}
            <Panel>
              <PanelHeader title="Vehicle detection trend" subtitle={`Vehicles tracked per day (${days}d)`} />
              <div className="h-64 px-4 pb-4">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trends?.trend ?? []} margin={{ top: 10, right: 10, left: -22, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#16202F" vertical={false} />
                    <XAxis dataKey="label" stroke="#556274" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="#556274" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={{ background: "#0E1624", border: "1px solid #1B2637", borderRadius: 10, fontSize: 12 }} />
                    <Line type="monotone" dataKey="vehicles" name="Vehicles" stroke={ACCENT} strokeWidth={2.5} dot={{ r: 3, fill: ACCENT }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Incident frequency */}
            <Panel>
              <PanelHeader title="Incident frequency" subtitle="Recorded incidents per day" />
              <div className="h-60 px-4 pb-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trends?.trend ?? []} margin={{ top: 10, right: 10, left: -26, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#16202F" vertical={false} />
                    <XAxis dataKey="label" stroke="#556274" fontSize={11} tickLine={false} axisLine={false} />
                    <YAxis stroke="#556274" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={{ background: "#0E1624", border: "1px solid #1B2637", borderRadius: 10, fontSize: 12 }} cursor={{ fill: "rgba(239,68,68,0.08)" }} />
                    <Bar dataKey="incidents" name="Incidents" fill={CRIT} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            {/* Category distribution */}
            <Panel>
              <PanelHeader title="Event category distribution" subtitle="Alerts by category" />
              <div className="h-60 px-4 pb-4">
                {trends && trends.distribution.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={trends.distribution.map((d) => ({ name: CAT_LABELS[d.category] ?? d.category, value: d.count }))} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius="75%" innerRadius="45%" paddingAngle={3} stroke="none">
                        {trends.distribution.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ background: "#0E1624", border: "1px solid #1B2637", borderRadius: 10, fontSize: 12 }} />
                      <Legend wrapperStyle={{ fontSize: 11, color: "#8A99B0" }} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-slate-500">No alerts recorded yet</div>
                )}
              </div>
            </Panel>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Camera-wise stats */}
            <Panel>
              <PanelHeader title="Camera-wise statistics" subtitle="Detections and alerts per camera" />
              <div className="h-64 px-4 pb-4">
                {trends && trends.camera_stats.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trends.camera_stats} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#16202F" horizontal={false} />
                      <XAxis type="number" stroke="#556274" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                      <YAxis type="category" dataKey="camera_name" width={110} stroke="#8A99B0" fontSize={11} tickLine={false} axisLine={false} interval={0} />
                      <Tooltip contentStyle={{ background: "#0E1624", border: "1px solid #1B2637", borderRadius: 10, fontSize: 12 }} />
                      <Legend wrapperStyle={{ fontSize: 11, color: "#8A99B0" }} />
                      <Bar dataKey="events" name="Detections" fill={ACCENT} radius={[0, 4, 4, 0]} maxBarSize={18} />
                      <Bar dataKey="alerts" name="Alerts" fill={WARN} radius={[0, 4, 4, 0]} maxBarSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-slate-500">No camera data yet</div>
                )}
              </div>
            </Panel>

            {/* Platform posture radar */}
            <Panel>
              <PanelHeader title="Platform posture" subtitle="Detection & alert pressure snapshot" />
              <div className="h-64 px-4 pb-4">
                {overview ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData} outerRadius="75%">
                      <PolarGrid stroke="#1B2637" />
                      <PolarAngleAxis dataKey="subject" stroke="#8A99B0" fontSize={11} />
                      <PolarRadiusAxis stroke="#1B2637" fontSize={10} />
                      <Radar name="Load" dataKey="v" stroke={ACCENT} fill={ACCENT} fillOpacity={0.25} />
                      <Tooltip contentStyle={{ background: "#0E1624", border: "1px solid #1B2637", borderRadius: 10, fontSize: 12 }} />
                    </RadarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-slate-500">Loading…</div>
                )}
              </div>
            </Panel>
          </div>
        </>
      )}

      {trends && trends.trend.every((t) => t.people === 0 && t.vehicles === 0 && t.incidents === 0) && (
        <div className="rounded-lg border border-info/30 bg-info/10 px-4 py-3 text-xs text-blue-200">
          📭 No data yet. Upload footage and run an analysis in Live Monitoring to populate charts from real events.
        </div>
      )}
    </div>
  );
}
