import { useEffect, useState } from "react";
import { Search, Sun, Clock, Radio } from "lucide-react";

export function Topbar({
  title,
  subtitle,
  right,
  clock = true,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  clock?: boolean;
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-cardline bg-[#0A111C]/90 backdrop-blur">
      <div className="flex items-center gap-4 px-5 py-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-lg font-semibold tracking-tight text-slate-100">{title}</h1>
          {subtitle && <p className="text-xs text-muted truncate">{subtitle}</p>}
        </div>
        <div className="hidden items-center gap-2 rounded-lg border border-cardline bg-[#0C1420] px-3 py-1.5 md:flex">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-ok live-dot" />
          <span className="text-[11px] font-medium text-muted">Live</span>
        </div>
        {clock && (
          <div className="hidden items-center gap-2 rounded-lg border border-cardline bg-[#0C1420] px-3 py-1.5 sm:flex">
            <Clock className="h-3.5 w-3.5 text-subtle" />
            <span className="font-mono text-xs tabular-nums text-slate-300">
              {now.toLocaleTimeString("en-IN", { hour12: true })}
            </span>
          </div>
        )}
        {right && <div className="flex items-center gap-2">{right}</div>}
      </div>
    </header>
  );
}
