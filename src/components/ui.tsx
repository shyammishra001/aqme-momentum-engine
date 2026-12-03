"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/* ------------------------------------------------------------------ hooks */

export function useApi<T>(path: string, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const r = await fetch(path);
      if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
      setData((await r.json()) as T);
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, error, loading, reload: load };
}

export function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function useInView<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setSeen(true)),
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return { ref, seen };
}

/* -------------------------------------------------------------- primitives */

export function Kicker({ children }: { children: ReactNode }) {
  return (
    <span className="font-display text-[15px] italic tracking-wide text-signal/85">
      {children}
    </span>
  );
}

export function Panel({
  children,
  className = "",
  label,
  right,
}: {
  children: ReactNode;
  className?: string;
  label?: string;
  right?: ReactNode;
}) {
  return (
    <section
      className={`relative border border-edge bg-panel/85 backdrop-blur-[2px] ${className}`}
    >
      {label && (
        <header className="flex items-center justify-between gap-4 border-b border-edge px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-3">
            <span className="h-1.5 w-1.5 bg-signal" />
            <h2 className="text-[11px] font-medium uppercase tracking-[0.24em] text-mute">
              {label}
            </h2>
          </div>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone = "bone",
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  tone?: "bone" | "up" | "down" | "signal" | "aqua";
}) {
  const toneCls =
    tone === "up"
      ? "text-up"
      : tone === "down"
        ? "text-down"
        : tone === "signal"
          ? "text-signal"
          : tone === "aqua"
            ? "text-aqua"
            : "text-bone";
  return (
    <div className="border border-edge bg-coal/70 px-3.5 py-3">
      <div className="text-[10px] uppercase tracking-[0.18em] text-mute">{label}</div>
      <div className={`tnum mt-1.5 text-xl font-medium leading-none ${toneCls}`}>{value}</div>
      {sub && <div className="mt-1.5 text-[11px] text-mute/80">{sub}</div>}
    </div>
  );
}

export function Chip({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: "neutral" | "up" | "down" | "signal" | "aqua";
  className?: string;
}) {
  const map = {
    neutral: "border-edge2 text-mute",
    up: "border-up/50 text-up bg-up/10",
    down: "border-down/50 text-down bg-down/10",
    signal: "border-signal/50 text-signal bg-signal/10",
    aqua: "border-aqua/40 text-aqua bg-aqua/10",
  } as const;
  return (
    <span
      className={`inline-flex items-center gap-1.5 border px-2 py-[3px] text-[10px] font-medium uppercase tracking-[0.16em] ${map[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------- confidence dial */

export function Dial({
  value,
  size = 132,
  label = "Confidence",
}: {
  value: number;
  size?: number;
  label?: string;
}) {
  const R = 52;
  const CIRC = 2 * Math.PI * R;
  const ARC = CIRC * 0.75; // 270° sweep
  const off = ARC * (1 - Math.max(0, Math.min(100, value)) / 100);
  const stroke = size / 132;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg viewBox="0 0 132 132" className="h-full w-full -rotate-[225deg]">
        <circle
          cx="66"
          cy="66"
          r={R}
          fill="none"
          stroke="var(--color-edge2)"
          strokeWidth={7 * stroke}
          strokeDasharray={`${ARC} ${CIRC}`}
          strokeLinecap="butt"
        />
        <circle
          cx="66"
          cy="66"
          r={R}
          fill="none"
          stroke="var(--color-signal)"
          strokeWidth={7 * stroke}
          strokeDasharray={`${ARC} ${CIRC}`}
          strokeLinecap="butt"
          className="dial-sweep"
          style={
            {
              "--dash-len": ARC,
              "--dash-off": off,
              strokeDashoffset: off,
            } as React.CSSProperties
          }
        />
        {Array.from({ length: 28 }).map((_, i) => {
          const a = (i / 27) * 0.75 * 2 * Math.PI;
          const x1 = 66 + Math.cos(a) * (R + 8);
          const y1 = 66 + Math.sin(a) * (R + 8);
          const x2 = 66 + Math.cos(a) * (R + 12);
          const y2 = 66 + Math.sin(a) * (R + 12);
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="var(--color-edge2)"
              strokeWidth={1}
            />
          );
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <div className="tnum text-[30px] font-semibold leading-none text-bone">
          {value}
          <span className="text-base text-signal">%</span>
        </div>
        <div className="mt-1 text-[9px] uppercase tracking-[0.2em] text-mute">{label}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------- 4-confirmation lamps */

export type LampDef = { key: string; title: string; detail: string };

export function Lamps({
  lamps,
  stagger = true,
}: {
  lamps: (LampDef & { on: boolean })[];
  stagger?: boolean;
}) {
  return (
    <div className="grid grid-cols-2 gap-px bg-edge sm:grid-cols-4">
      {lamps.map((l, i) => (
        <div
          key={l.key}
          className="relative bg-coal px-3 py-2.5"
          style={stagger ? { animationDelay: `${140 + i * 150}ms` } : undefined}
        >
          <div className="flex items-center gap-2">
            <span
              className={`lamp inline-block h-2 w-2 rounded-full ${
                l.on ? "bg-up shadow-[0_0_8px_rgba(53,199,122,0.9)]" : "bg-edge2"
              }`}
              style={stagger ? { animationDelay: `${200 + i * 150}ms` } : undefined}
            />
            <span
              className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${
                l.on ? "text-bone" : "text-mute/70"
              }`}
            >
              {l.title}
            </span>
            <span className="ml-auto tnum text-[10px] text-mute">{i + 1}/4</span>
          </div>
          <p className="mt-1.5 line-clamp-2 text-[10.5px] leading-snug text-mute/85">{l.detail}</p>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- misc bits */

export function Bar({ pct, tone = "signal" }: { pct: number; tone?: "signal" | "up" | "down" }) {
  const bg = tone === "up" ? "bg-up" : tone === "down" ? "bg-down" : "bg-signal";
  return (
    <div className="h-1.5 w-full bg-edge">
      <div
        className={`h-full ${bg} transition-[width] duration-700`}
        style={{ width: `${Math.max(2, Math.min(100, pct))}%` }}
      />
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 px-5 py-10 text-mute">
      <span className="blink inline-block h-2 w-2 bg-signal" />
      <span className="text-[11px] uppercase tracking-[0.24em]">{label}…</span>
    </div>
  );
}

export function ErrorBox({ msg }: { msg: string }) {
  return (
    <div className="border border-down/40 bg-down/10 px-4 py-3 text-[12px] text-down">
      {msg}
    </div>
  );
}

export function Switch({
  on,
  onChange,
  disabled,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-5 w-10 border transition-colors ${
        on ? "border-up/60 bg-up/20" : "border-edge2 bg-coal"
      } ${disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer"}`}
    >
      <span
        className={`absolute top-[2px] h-[14px] w-[14px] transition-all ${
          on ? "left-[22px] bg-up" : "left-[2px] bg-mute"
        }`}
      />
    </button>
  );
}
