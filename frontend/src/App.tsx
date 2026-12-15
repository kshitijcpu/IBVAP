import { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { Sidebar, MobileNav } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import { Login } from "./pages/Login";
import { Overview } from "./pages/Overview";
import { Cameras } from "./pages/Cameras";
import { LiveMonitoring } from "./pages/LiveMonitoring";
import { AIAnalytics } from "./pages/AIAnalytics";
import { Alerts } from "./pages/Alerts";
import { Incidents } from "./pages/Incidents";
import { Reports } from "./pages/Reports";
import { SystemHealth } from "./pages/SystemHealth";
import { Settings } from "./pages/Settings";
import { api } from "./api/client";

const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  "/": { title: "Overview", subtitle: "Command dashboard — cameras, alerts and system health" },
  "/cameras": { title: "Camera Management", subtitle: "Add cameras, upload footage, monitor status" },
  "/live": { title: "Live Monitoring", subtitle: "Real-time YOLO + ByteTrack analysis stream" },
  "/analytics": { title: "AI Analytics", subtitle: "Detection trends, alert distribution and camera-wise stats" },
  "/alerts": { title: "Intrusion Alerts", subtitle: "Zone entries, detections and movement events" },
  "/incidents": { title: "Incident Management", subtitle: "Investigate and resolve recorded incidents" },
  "/reports": { title: "Reports", subtitle: "Download summaries and event exports" },
  "/health": { title: "System Health", subtitle: "Backend, model, database and camera status" },
  "/settings": { title: "Settings", subtitle: "Platform and inference configuration" },
};

function Shell() {
  const { user, loading } = useAuth();
  const [backendOk, setBackendOk] = useState<boolean | null>(null);
  const location = useLocation();

  useEffect(() => {
    let mounted = true;
    const check = async () => {
      try {
        await api.health();
        if (mounted) setBackendOk(true);
      } catch {
        if (mounted) setBackendOk(false);
      }
    };
    check();
    const id = setInterval(check, 20000);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, []);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-base">
        <div className="flex flex-col items-center gap-3 text-muted">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          <p className="text-sm">Loading IBVAP…</p>
        </div>
      </div>
    );
  }

  if (!user && location.pathname !== "/login") {
    return <Navigate to="/login" replace />;
  }

  const meta = PAGE_META[location.pathname] ?? { title: "IBVAP", subtitle: "" };

  if (location.pathname === "/login") {
    return <Login />;
  }

  return (
    <div className="flex h-screen overflow-hidden bg-base">
      <Sidebar backendOk={backendOk !== false} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar title={meta.title} subtitle={meta.subtitle} />
        <main className="flex-1 overflow-y-auto p-5 pb-24 md:pb-5">
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/cameras" element={<Cameras />} />
            <Route path="/live" element={<LiveMonitoring />} />
            <Route path="/analytics" element={<AIAnalytics />} />
            <Route path="/alerts" element={<Alerts />} />
            <Route path="/incidents" element={<Incidents />} />
            <Route path="/reports" element={<Reports />} />
            <Route path="/health" element={<SystemHealth />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
      <MobileNav />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </BrowserRouter>
  );
}
