import { useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Cctv,
  MonitorPlay,
  BrainCircuit,
  BellRing,
  FileWarning,
  FileBarChart,
  HeartPulse,
  Settings,
  LogOut,
  ShieldCheck,
  Bell,
  ChevronDown,
  Eye,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api } from "../api/client";

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/cameras", label: "Camera Management", icon: Cctv },
  { to: "/live", label: "Live Monitoring", icon: MonitorPlay },
  { to: "/analytics", label: "AI Analytics", icon: BrainCircuit },
  { to: "/alerts", label: "Intrusion Alerts", icon: BellRing },
  { to: "/incidents", label: "Incident Management", icon: FileWarning },
  { to: "/reports", label: "Reports", icon: FileBarChart },
  { to: "/health", label: "System Health", icon: HeartPulse },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar({ backendOk }: { backendOk: boolean }) {
  const { user, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [openAlerts, setOpenAlerts] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mounted = true;
    const tick = async () => {
      try {
        const stats = await api.alertStats();
        if (mounted) setOpenAlerts(stats.by_status?.open ?? 0);
      } catch {
        /* ignore */
      }
    };
    tick();
    const id = setInterval(tick, 15000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <aside className="hidden md:flex w-[264px] shrink-0 flex-col border-r border-cardline bg-[#0B1220]">
      {/* Brand */}
      <div className="border-b border-cardline px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/15 ring-1 ring-accent/40">
            <ShieldCheck className="h-5 w-5 text-accent2" />
          </div>
          <div>
            <p className="font-display text-lg font-bold leading-none tracking-wide text-slate-100">
              IBVAP
            </p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle">
              AI Video Analytics
            </p>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-1.5">
          <span className={`inline-block h-2 w-2 rounded-full ${backendOk ? "bg-ok live-dot" : "bg-crit"}`} />
          <span className="text-[11px] font-medium text-muted">{backendOk ? "Backend connected" : "Backend offline"}</span>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <p className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-subtle">Command</p>
        <ul className="space-y-0.5">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  `group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-all ${
                    isActive
                      ? "bg-accent/15 text-accent2 ring-1 ring-accent/30"
                      : "text-slate-400 hover:bg-[#131E30] hover:text-slate-200"
                  }`
                }
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span className="flex-1">{label}</span>
                {to === "/alerts" && openAlerts > 0 && (
                  <span className="rounded-md bg-crit px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {openAlerts}
                  </span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {/* Bottom: system status + notifications + user */}
      <div className="border-t border-cardline p-3">
        <div className="flex items-center gap-2 rounded-lg bg-[#0C1420] px-3 py-2">
          <span className={`inline-block h-2 w-2 rounded-full ${backendOk ? "bg-ok" : "bg-slate-600"}`} />
          <span className="text-[11px] text-muted">System nominal</span>
          <span className="ml-auto text-[10px] text-subtle">v0.1.0</span>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <button
            onClick={() => navigate("/alerts")}
            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-cardline text-slate-400 hover:bg-[#131E30] hover:text-slate-200 focus-ring"
            title="Intrusion alerts"
          >
            <Bell className="h-4 w-4" />
            {openAlerts > 0 && (
              <span className="absolute -right-1 -top-1 rounded-full bg-crit px-1.5 text-[9px] font-bold text-white ring-2 ring-[#0B1220]">
                {openAlerts > 99 ? "99+" : openAlerts}
              </span>
            )}
          </button>

          <div className="relative flex-1" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className="flex w-full items-center gap-2 rounded-lg border border-cardline px-2.5 py-2 text-left hover:bg-[#131E30] focus-ring"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/20 text-xs font-bold uppercase text-accent2">
                {(user?.username?.[0] ?? "?").toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-slate-200">{user?.username ?? "—"}</span>
                <span className="block text-[10px] uppercase tracking-wide text-subtle">{user?.role ?? "viewer"}</span>
              </span>
              <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform ${menuOpen ? "rotate-180" : ""}`} />
            </button>

            {menuOpen && (
              <div className="absolute bottom-11 left-0 right-0 z-40 rounded-lg border border-cardline bg-[#0E1624] p-1 shadow-2xl">
                <div className="border-b border-cardline px-3 py-2">
                  <p className="text-xs font-medium text-slate-200">{user?.username}</p>
                  <p className="text-[10px] text-muted">{user?.email ?? ""}</p>
                </div>
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    logout();
                    navigate("/login");
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs text-red-300 hover:bg-crit/15"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign out
                </button>
                <div className="mt-1 flex items-center gap-2 px-3 py-1.5 text-[10px] text-muted">
                  <Eye className="h-3 w-3" />
                  {isAdmin ? "Full administrative access" : "Read-only role"}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
}

export function MobileNav() {
  return (
    <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-cardline bg-[#0B1220]/95 backdrop-blur px-2 py-2">
      <div className="flex justify-around">
        {NAV.slice(0, 4).map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-[9px] font-medium uppercase tracking-wide ${
                isActive ? "text-accent2" : "text-slate-500"
              }`
            }
          >
            <Icon className="h-4 w-4" />
            <span className="max-w-14 truncate">{label.split(" ")[0]}</span>
          </NavLink>
        ))}
      </div>
    </div>
  );
}
