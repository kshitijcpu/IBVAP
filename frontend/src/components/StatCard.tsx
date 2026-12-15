export function StatCard({
  icon,
  label,
  value,
  hint,
  accent = "info",
  loading = false,
}: {
  icon?: React.ReactNode;
  label: string;
  value: React.ReactNode;
  hint?: string;
  accent?: "info" | "ok" | "warn" | "crit" | "muted";
  loading?: boolean;
}) {
  const accentRing = {
    info: "bg-accent/10 text-accent2 ring-accent/20",
    ok: "bg-ok/10 text-emerald-300 ring-ok/20",
    warn: "bg-warn/10 text-amber-300 ring-warn/20",
    crit: "bg-crit/10 text-red-300 ring-crit/20",
    muted: "bg-slate-500/10 text-slate-400 ring-slate-500/20",
  }[accent];

  return (
    <div className="panel p-4 flex items-center gap-4">
      <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${accentRing}`}>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{label}</p>
        {loading ? (
          <div className="mt-1 h-7 w-20 shimmer rounded" />
        ) : (
          <p className="mt-0.5 font-display text-2xl font-semibold text-slate-100 leading-none">{value}</p>
        )}
        {hint && <p className="mt-1 text-[11px] text-subtle truncate">{hint}</p>}
      </div>
    </div>
  );
}

export function ProgressBar({ value, className = "" }: { value: number; className?: string }) {
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-[#16202F] ${className}`}>
      <div
        className="h-full rounded-full bg-gradient-to-r from-accent to-accent2 transition-all duration-500"
        style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }}
      />
    </div>
  );
}
