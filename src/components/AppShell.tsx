"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { EngineProvider, useEngine } from "@/components/EngineContext";
import { Badge, Btn, Select } from "@/components/ui";

function Icon({ name, className = "h-4 w-4" }: { name: string; className?: string }) {
  const paths: Record<string, ReactNode> = {
    radar: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="4.5" />
        <path d="M12 12 19 7" />
      </>
    ),
    bolt: <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z" />,
    brain: (
      <>
        <path d="M9 3a3 3 0 0 0-3 3 3 3 0 0 0-1 5.8V15a3 3 0 0 0 3 3h1v3" />
        <path d="M15 3a3 3 0 0 1 3 3 3 3 0 0 1 1 5.8V15a3 3 0 0 1-3 3h-1v3" />
      </>
    ),
    vault: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="12" cy="12" r="3.4" />
        <path d="M12 8.6V6M12 18v-2.6M8.6 12H6M18 12h-2.6" />
      </>
    ),
    sliders: (
      <>
        <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
        <circle cx="16" cy="6" r="1.6" />
        <circle cx="10" cy="12" r="1.6" />
        <circle cx="18" cy="18" r="1.6" />
      </>
    ),
    telegram: <path d="M21.5 3.5 2.8 10.9l5.6 2 2 6 3.1-4 4.9 3.6 3.1-15z" />,
    code: (
      <>
        <path d="m8 6-6 6 6 6M16 6l6 6-6 6M13.5 3.5l-3 17" />
      </>
    ),
    book: (
      <>
        <path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v18H6.5A2.5 2.5 0 0 0 4 22z" />
        <path d="M8 7h8M8 11h6" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {paths[name]}
    </svg>
  );
}

const NAV = [
  { href: "/", label: "Live Scanner", icon: "radar", hint: "multi-asset momentum" },
  { href: "/signals", label: "Signal Desk", icon: "bolt", hint: "research breakdown" },
  { href: "/learning", label: "Self-Learning Lab", icon: "brain", hint: "adaptive weights" },
  { href: "/persistence", label: "GitHub Memory", icon: "vault", hint: "signals_log.csv" },
  { href: "/settings", label: "Config & Telegram", icon: "sliders", hint: "bot + repo" },
  { href: "/python", label: "Streamlit Kit", icon: "code", hint: "app.py + deploy" },
  { href: "/guide", label: "Deploy Guide", icon: "book", hint: "GitHub → Cloud" },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-4 pt-5 pb-4">
      <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0">
        <defs>
          <linearGradient id="brandg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f0a52c" />
            <stop offset="100%" stopColor="#49cfe0" />
          </linearGradient>
        </defs>
        <path d="M20 2.5 35.5 11v18L20 37.5 4.5 29V11z" fill="none" stroke="url(#brandg)" strokeWidth="1.6" />
        <path d="M11 25.5 16 18l4 4 5-9 4 6" fill="none" stroke="#f0a52c" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="20" cy="20" r="17" fill="none" stroke="#1f2a37" strokeWidth="0.8" />
      </svg>
      <div className="min-w-0">
        <div className="font-display text-[13px] font-700 leading-tight tracking-[0.06em] text-chalk">AQME</div>
        <div className="font-mono text-[9px] uppercase leading-tight tracking-[0.16em] text-fog">
          Autonomous Quant &amp;
          <br />
          Telegram Momentum
        </div>
      </div>
    </div>
  );
}

function Sidebar() {
  const pathname = usePathname();
  const { snapshot, running, error } = useEngine();
  return (
    <aside className="sticky top-0 z-20 hidden h-screen w-[248px] shrink-0 flex-col border-r border-line bg-ink-900/70 backdrop-blur-sm lg:flex">
      <Brand />
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-4">
        {NAV.map((n) => {
          const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              className={`group flex items-start gap-2.5 rounded border px-2.5 py-2 transition-all ${
                active
                  ? "border-amber-signal/45 bg-amber-signal/10 text-amber-signal"
                  : "border-transparent text-fog hover:border-line hover:bg-ink-850/70 hover:text-chalk"
              }`}
            >
              <span className="mt-0.5 shrink-0">
                <Icon name={n.icon} />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-[13px] font-600 leading-tight tracking-wide">{n.label}</span>
                <span className="block font-mono text-[9px] uppercase tracking-[0.14em] text-fog/70">{n.hint}</span>
              </span>
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-line-soft px-3 py-3">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${running && !error ? "bg-long live-dot" : "bg-short"}`} />
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-fog">
            {error ? "engine fault" : running ? "engine live" : "engine paused"}
          </span>
        </div>
        <div className="mt-1.5 tnum text-[11px] text-fog/85">
          cycle #{snapshot?.cycle ?? 0} · {snapshot?.universeSize ?? 0} instruments
        </div>
      </div>
    </aside>
  );
}

function TopBar() {
  const { snapshot, running, setRunning, speed, setSpeed, error, busy, forceCycle } = useEngine();
  const breadth = snapshot?.breadth ?? 0;
  const tone = breadth >= 55 ? "long" : breadth <= 45 ? "short" : "amber";
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-ink-950/85 backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 lg:px-6">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-fog">Market clock</span>
          <span className="tnum font-display text-lg font-700 leading-none text-amber-signal">
            {snapshot?.marketTime ?? "--:--"}
          </span>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-fog">IST</span>
        </div>
        <div className="hidden items-baseline gap-2 md:flex">
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">Session</span>
          <span className="text-[12px] text-chalk/90">{snapshot?.sessionDay ?? "—"}</span>
        </div>
        <div className="flex items-center gap-3">
          <Badge tone={tone}>A/D {snapshot?.advancing ?? 0}/{snapshot?.declining ?? 0}</Badge>
          <Badge tone={tone}>Breadth {breadth.toFixed(1)}%</Badge>
          <Badge tone={(snapshot?.vix ?? 0) > 16 ? "short" : "aqua"}>VIX {snapshot?.vix?.toFixed(2) ?? "—"}</Badge>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="w-[124px] py-1 text-[10px]"
            aria-label="scan interval"
          >
            <option value={1400}>1.4s / cycle</option>
            <option value={2600}>2.6s / cycle</option>
            <option value={5000}>5.0s / cycle</option>
            <option value={10000}>10s / cycle</option>
          </Select>
          <Btn onClick={() => void forceCycle(1)} loading={busy} variant="ghost">
            step
          </Btn>
          <Btn onClick={() => setRunning(!running)} variant={running ? "primary" : "ghost"}>
            {running ? "pause engine" : "resume engine"}
          </Btn>
        </div>
      </div>
      {error && (
        <div className="border-t border-short/30 bg-short/10 px-4 py-1.5 font-mono text-[11px] text-short lg:px-6">
          engine error · {error}
        </div>
      )}
      <nav className="flex gap-1 overflow-x-auto border-t border-line-soft px-3 py-2 lg:hidden">
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className="shrink-0 rounded border border-line bg-ink-850/70 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-fog"
          >
            {n.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

function Toasts() {
  const { toasts, dismiss } = useEngine();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[320px] flex-col gap-2">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className={`toast-in pointer-events-auto rounded border bg-ink-900/95 px-3 py-2.5 text-left shadow-[0_20px_40px_-24px_rgba(0,0,0,1)] backdrop-blur ${
            t.tone === "long" ? "border-long/45" : t.tone === "short" ? "border-short/45" : "border-amber-signal/45"
          }`}
        >
          <div
            className={`font-display text-[12px] font-700 tracking-wide ${
              t.tone === "long" ? "text-long" : t.tone === "short" ? "text-short" : "text-amber-signal"
            }`}
          >
            {t.title}
          </div>
          <div className="tnum mt-0.5 text-[11px] leading-snug text-fog">{t.body}</div>
        </button>
      ))}
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="relative z-10 flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="flex-1 px-4 py-5 lg:px-6">{children}</main>
        <footer className="border-t border-line-soft px-4 py-3 lg:px-6">
          <p className="font-mono text-[10px] leading-relaxed tracking-[0.1em] text-fog/70">
            AQME · Autonomous Quant &amp; Telegram Momentum Engine — self-learning scanner over NSE/BSE equities and
            NIFTY 50 / BANKNIFTY / FINNIFTY. Market data in this deployment is a calibrated tick simulator; the bundled
            Streamlit kit wires the same logic to live free feeds (Yahoo Finance / NSE archives). Educational tooling
            only — not investment advice.
          </p>
        </footer>
      </div>
      <Toasts />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <EngineProvider>
      <Shell>{children}</Shell>
    </EngineProvider>
  );
}

export { Icon };
