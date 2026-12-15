import type { ReactNode } from "react";

const SEVERITY_MAP: Record<string, string> = {
  low: "badge-muted",
  medium: "badge-info",
  high: "badge-warn",
  critical: "badge-crit",
};

const STATUS_MAP: Record<string, string> = {
  online: "badge-ok",
  active: "badge-ok",
  open: "badge-warn",
  acknowledged: "badge-info",
  resolved: "badge-ok",
  investigating: "badge-info",
  closed: "badge-muted",
  offline: "badge-crit",
  failed: "badge-crit",
  error: "badge-crit",
  unknown: "badge-muted",
  stopped: "badge-warn",
  completed: "badge-ok",
  running: "badge-ok",
  starting: "badge-info",
  idle: "badge-muted",
  uploaded: "badge-info",
};

export function SeverityBadge({ severity }: { severity: string }) {
  const cls = SEVERITY_MAP[severity] || "badge-muted";
  return <span className={`badge ${cls}`}>{severity}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_MAP[status] || "badge-muted";
  return <span className={`badge ${cls}`}>{status}</span>;
}

export function Dot({ color, className = "" }: { color: "ok" | "warn" | "crit" | "muted" | "info"; className?: string }) {
  const map = {
    ok: "bg-ok",
    warn: "bg-warn",
    crit: "bg-crit",
    muted: "bg-slate-500",
    info: "bg-accent",
  } as const;
  return <span className={`inline-block h-2 w-2 rounded-full ${map[color]} ${className}`} />;
}
