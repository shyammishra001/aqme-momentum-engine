"use client";

import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { useState } from "react";

export type Tone = "long" | "short" | "amber" | "aqua" | "violet" | "neutral";

const toneText: Record<Tone, string> = {
  long: "text-long",
  short: "text-short",
  amber: "text-amber-signal",
  aqua: "text-aqua",
  violet: "text-violet-sig",
  neutral: "text-fog",
};

const toneChip: Record<Tone, string> = {
  long: "bg-long/12 text-long border-long/35",
  short: "bg-short/12 text-short border-short/35",
  amber: "bg-amber-signal/12 text-amber-signal border-amber-signal/35",
  aqua: "bg-aqua/12 text-aqua border-aqua/35",
  violet: "bg-violet-sig/12 text-violet-sig border-violet-sig/35",
  neutral: "bg-white/4 text-fog border-line",
};

const toneStroke: Record<Tone, string> = {
  long: "#2fd18c",
  short: "#ff5f74",
  amber: "#f0a52c",
  aqua: "#49cfe0",
  violet: "#9b8cff",
  neutral: "#8b9aad",
};

export function Panel({
  title,
  kicker,
  right,
  children,
  className = "",
  bodyClass = "",
}: {
  title?: ReactNode;
  kicker?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
}) {
  return (
    <section
      className={`relative rounded-lg border border-line bg-ink-900/85 panel-sheen shadow-[0_18px_44px_-28px_rgba(0,0,0,0.9)] ${className}`}
    >
      {(title || right) && (
        <header className="flex items-start justify-between gap-4 border-b border-line-soft px-4 py-3">
          <div className="min-w-0">
            {kicker && (
              <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-amber-signal/80">{kicker}</div>
            )}
            {title && (
              <h2 className="font-display text-[15px] font-600 tracking-wide text-chalk truncate">{title}</h2>
            )}
          </div>
          {right && <div className="shrink-0 flex items-center gap-2">{right}</div>}
        </header>
      )}
      <div className={bodyClass || "p-4"}>{children}</div>
    </section>
  );
}

export function Badge({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] ${toneChip[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone = "neutral",
  wide = false,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
  wide?: boolean;
}) {
  return (
    <div className={`rounded-lg border border-line bg-ink-850/80 px-3 py-2.5 ${wide ? "col-span-2" : ""}`}>
      <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-fog/80">{label}</div>
      <div className={`tnum mt-1 text-xl font-600 leading-none ${toneText[tone]}`}>{value}</div>
      {sub && <div className="mt-1 text-[11px] leading-tight text-fog">{sub}</div>}
    </div>
  );
}

export function Sparkline({
  data,
  tone = "amber",
  width = 116,
  height = 34,
  showArea = true,
}: {
  data: number[];
  tone?: Tone;
  width?: number;
  height?: number;
  showArea?: boolean;
}) {
  if (!data || data.length < 2) {
    return <div style={{ width, height }} className="rounded bg-ink-800" />;
  }
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const step = width / (data.length - 1);
  const points = data.map((v, i) => [i * step, height - ((v - min) / span) * (height - 4) - 2] as const);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  const stroke = toneStroke[tone];
  const gid = `g-${stroke.replace("#", "")}-${data.length}-${Math.round(min)}`;
  return (
    <svg width={width} height={height} className="overflow-visible">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.34" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      {showArea && <path d={area} fill={`url(#${gid})`} />}
      <path d={line} fill="none" stroke={stroke} strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={points[points.length - 1][0]} cy={points[points.length - 1][1]} r="1.9" fill={stroke} />
    </svg>
  );
}

export function Meter({ value, max = 1, tone = "amber", label }: { value: number; max?: number; tone?: Tone; label?: string }) {
  const pct = Math.max(0, Math.min(1, value / (max || 1))) * 100;
  return (
    <div className="w-full">
      {label && (
        <div className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-fog">
          <span>{label}</span>
          <span className={toneText[tone]}>{(value * 100).toFixed(0)}%</span>
        </div>
      )}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-800">
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: toneStroke[tone] }} />
      </div>
    </div>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "danger" | "long" | "short";
  size?: "sm" | "md";
  loading?: boolean;
};

export function Btn({ variant = "ghost", size = "sm", loading = false, className = "", children, ...rest }: BtnProps) {
  const base =
    "relative inline-flex items-center justify-center gap-1.5 rounded border font-mono uppercase tracking-[0.14em] transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-45";
  const sizes = size === "sm" ? "px-2.5 py-1.5 text-[10px]" : "px-3.5 py-2 text-[11px]";
  const variants: Record<string, string> = {
    primary: "border-amber-signal/60 bg-amber-signal/15 text-amber-signal hover:bg-amber-signal/25 hover:border-amber-signal",
    ghost: "border-line bg-ink-800/70 text-chalk/85 hover:border-fog/45 hover:text-chalk",
    danger: "border-short/45 bg-short/12 text-short hover:bg-short/22",
    long: "border-long/45 bg-long/12 text-long hover:bg-long/22",
    short: "border-short/45 bg-short/12 text-short hover:bg-short/22",
  };
  return (
    <button className={`${base} ${sizes} ${variants[variant]} ${className}`} {...rest}>
      {loading && <span className="h-2.5 w-2.5 animate-spin rounded-full border border-current border-t-transparent" />}
      {children}
    </button>
  );
}

export function ScoreDial({ score, grade, size = 66 }: { score: number; grade: string; size?: number }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const pctv = Math.max(0, Math.min(100, score)) / 100;
  const tone = score >= 76 ? "#2fd18c" : score >= 64 ? "#f0a52c" : score >= 55 ? "#49cfe0" : "#8b9aad";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1b2531" strokeWidth="4" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${c * pctv} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="tnum text-[15px] font-600 leading-none" style={{ color: tone }}>
          {score.toFixed(0)}
        </span>
        <span className="font-mono text-[9px] tracking-[0.16em] text-fog">{grade}</span>
      </div>
    </div>
  );
}

export function Tabs({
  items,
  active,
  onChange,
}: {
  items: { key: string; label: string; count?: number }[];
  active: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.map((it) => (
        <button
          key={it.key}
          onClick={() => onChange(it.key)}
          className={`rounded border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.16em] transition-colors ${
            active === it.key
              ? "border-amber-signal/60 bg-amber-signal/15 text-amber-signal"
              : "border-line bg-ink-850/60 text-fog hover:text-chalk"
          }`}
        >
          {it.label}
          {it.count !== undefined && <span className="ml-1.5 text-fog/70">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-fog">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint && <p className="mt-1.5 text-[11px] leading-snug text-fog/85">{hint}</p>}
    </label>
  );
}

export function TextInput({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full rounded border border-line bg-ink-950/70 px-2.5 py-2 font-mono text-[12px] text-chalk outline-none transition-colors placeholder:text-fog/45 focus:border-amber-signal/60 ${className}`}
      {...rest}
    />
  );
}

export function Select({ className = "", children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full rounded border border-line bg-ink-950/70 px-2.5 py-2 font-mono text-[12px] text-chalk outline-none focus:border-amber-signal/60 ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2"
      aria-pressed={checked}
    >
      <span
        className={`relative h-4.5 w-9 rounded-full border transition-colors ${
          checked ? "border-long/60 bg-long/25" : "border-line bg-ink-800"
        }`}
      >
        <span
          className={`absolute top-0.5 h-3 w-3 rounded-full transition-all ${
            checked ? "left-4.5 bg-long" : "left-0.5 bg-fog/60"
          }`}
        />
      </span>
      {label && <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-fog">{label}</span>}
    </button>
  );
}

export function CopyBtn({ text, label = "copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Btn
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        } catch {
          setDone(false);
        }
      }}
    >
      {done ? "copied" : label}
    </Btn>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded border border-dashed border-line px-6 py-10 text-center">
      <div className="font-display text-[15px] tracking-wide text-chalk/90">{title}</div>
      {hint && <p className="max-w-md text-[12px] leading-relaxed text-fog">{hint}</p>}
      {action}
    </div>
  );
}

export function KeyValue({ k, v, tone = "neutral" }: { k: string; v: ReactNode; tone?: Tone }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line-soft py-1.5 last:border-0">
      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-fog">{k}</span>
      <span className={`tnum text-[12px] ${toneText[tone]}`}>{v}</span>
    </div>
  );
}
