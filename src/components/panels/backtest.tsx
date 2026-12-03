"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { Chip, ErrorBox, Kicker, Loading, Panel, Stat, Switch, useApi } from "@/components/ui";

type Rule = {
  key: string;
  num: number;
  name: string;
  description: string;
  winRate: number;
  avgRR: number;
  maxDD: number;
  profitFactor: number;
  trades: number;
  exposure: string;
  weight: number;
  enabled: boolean;
};

type Resp = {
  rules: Rule[];
  curves: Record<string, Array<{ day: number; value: number }>>;
  threshold: number;
  summary: {
    years: number;
    window: string;
    instruments: number;
    totalTrades: number;
    avgWinRate: number;
    pooledWinRate: number;
    enabledCount: number;
    disabledCount: number;
    bestKey: string;
    bestWinRate: number;
    worstKey: string;
    worstWinRate: number;
    avgRR: number;
    avgPF: number;
  };
};

const PALETTE = [
  "#f2a93b",
  "#4cc9c0",
  "#35c77a",
  "#e4edee",
  "#9fb4bb",
  "#e5484d",
  "#8f6420",
];

function EquityCurve({ curves, rules }: { curves: Resp["curves"]; rules: Rule[] }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const shown = rules.filter((r) => curves[r.key]?.length && !hidden.has(r.key));

  const { path, min, max } = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of shown) {
      for (const p of curves[r.key]) {
        lo = Math.min(lo, p.value);
        hi = Math.max(hi, p.value);
      }
    }
    if (!isFinite(lo)) return { path: "", min: 0, max: 1 };
    const pad = (hi - lo) * 0.08;
    lo -= pad;
    hi += pad;
    const W = 1000;
    const H = 260;
    const d: Record<string, string> = {};
    for (const r of shown) {
      const pts = curves[r.key];
      d[r.key] = pts
        .map((p, i) => {
          const x = (i / Math.max(1, pts.length - 1)) * W;
          const y = H - ((p.value - lo) / (hi - lo)) * H;
          return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ");
    }
    return { path: JSON.stringify(d), min: lo, max: hi, d };
  }, [shown, curves]);

  const paths = useMemo(() => (path ? (JSON.parse(path) as Record<string, string>) : {}), [path]);

  if (!shown.length) return <div className="px-5 py-10 text-center text-mute">Select a rule</div>;

  return (
    <div>
      <div className="flex flex-wrap gap-2 border-b border-edge px-4 py-3">
        {rules.map((r, i) => {
          const off = hidden.has(r.key);
          return (
            <button
              key={r.key}
              onClick={() =>
                setHidden((s) => {
                  const n = new Set(s);
                  if (n.has(r.key)) n.delete(r.key);
                  else n.add(r.key);
                  return n;
                })
              }
              className={`flex items-center gap-1.5 border px-2 py-1 text-[10px] uppercase tracking-[0.12em] transition-colors ${
                off ? "border-edge text-mute/60" : "border-edge2 text-bone"
              }`}
            >
              <span
                className="h-2 w-4"
                style={{ background: off ? "transparent" : PALETTE[i % PALETTE.length] }}
              />
              {r.key}
              <span className="tnum text-mute">{(r.winRate * 100).toFixed(1)}%</span>
            </button>
          );
        })}
      </div>
      <svg viewBox="0 0 1000 260" width="100%" height={260} preserveAspectRatio="none" className="block">
        {[0, 1, 2, 3, 4].map((i) => (
          <line
            key={i}
            x1={0}
            x2={1000}
            y1={(260 / 4) * i}
            y2={(260 / 4) * i}
            stroke="var(--color-edge)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {shown.map((r, i) => (
          <path
            key={r.key}
            d={paths[r.key]}
            fill="none"
            stroke={PALETTE[i % PALETTE.length]}
            strokeWidth={r.enabled ? 2 : 1.2}
            strokeDasharray={r.enabled ? undefined : "4 4"}
            opacity={r.enabled ? 1 : 0.5}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <div className="flex items-center justify-between border-t border-edge px-4 py-2 text-[10px] uppercase tracking-[0.14em] text-mute">
        <span>Feb 2021 → Feb 2026 · 261 weekly marks</span>
        <span className="tnum">
          indexed 100 → {max.toFixed(0)} peak · {min.toFixed(0)} trough
        </span>
      </div>
    </div>
  );
}

export function BacktestPanel() {
  const { data, error, loading, reload } = useApi<Resp>("/api/backtest", []);
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (key: string, enabled: boolean) => {
    setBusy(key);
    try {
      await fetch("/api/backtest", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, enabled }),
      });
      await reload();
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <Panel label="5-Year Backtest Lab"><Loading label="Crunching 5 years of bars" /></Panel>;
  if (error) return <ErrorBox msg={error} />;
  if (!data) return null;

  const s = data.summary;

  return (
    <div className="space-y-5">
      <div className="relative isolate overflow-hidden border border-edge">
        <Image
          src="/images/floor.jpg"
          alt="Dalal Street at dusk"
          fill
          sizes="(max-width: 1200px) 100vw, 1100px"
          className="object-cover object-center opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/85 to-ink/30" />
        <div className="relative px-5 py-7 sm:px-8">
          <Kicker>02 — 5-Year Backtest &amp; Formula Optimizer</Kicker>
          <h2 className="mt-2 max-w-2xl font-display text-[34px] leading-[1.02] text-bone sm:text-[46px]">
            Five years. Seven formulas.
            <span className="italic text-signal"> One 65% gate.</span>
          </h2>
          <p className="mt-3 max-w-xl text-[12.5px] leading-relaxed text-mute">
            {s.window} · {s.instruments} instruments · {s.totalTrades.toLocaleString("en-IN")} closed
            trades. Sirf unhi rules ko Active Signal Engine ke liye enable kiya jaata hai jinka
            historical win rate {data.threshold * 100}% se upar hai.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Pooled win rate" value={`${s.pooledWinRate}%`} sub="trade-weighted, all rules" tone="up" />
        <Stat label="Average R:R" value={s.avgRR.toFixed(2)} sub="avg win ÷ avg loss" tone="signal" />
        <Stat label="Avg profit factor" value={s.avgPF.toFixed(2)} sub="gross win ÷ gross loss" tone="aqua" />
        <Stat label="Rules enabled" value={`${s.enabledCount} / ${s.enabledCount + s.disabledCount}`} sub={`> ${data.threshold * 100}% win rate`} tone="up" />
        <Stat label="Best rule" value={`${s.bestKey} · ${s.bestWinRate}%`} sub="top of the gate" tone="signal" />
        <Stat label="Rejected rule" value={`${s.worstKey} · ${s.worstWinRate}%`} sub="below gate, switched off" tone="down" />
      </div>

      <Panel
        label="Rule validation engine — Win Rate, R:R, Max Drawdown, Profit Factor"
        right={
          <span className="text-[10px] uppercase tracking-[0.16em] text-mute">
            gate: win rate &gt; {data.threshold * 100}%
          </span>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left">
            <thead>
              <tr className="border-b border-edge text-[9.5px] uppercase tracking-[0.16em] text-mute">
                <th className="px-4 py-2.5 font-medium">#</th>
                <th className="px-4 py-2.5 font-medium">Rule / formula</th>
                <th className="px-4 py-2.5 font-medium">Trades</th>
                <th className="px-4 py-2.5 font-medium">Win rate</th>
                <th className="px-4 py-2.5 font-medium">R:R</th>
                <th className="px-4 py-2.5 font-medium">Max DD</th>
                <th className="px-4 py-2.5 font-medium">PF</th>
                <th className="px-4 py-2.5 font-medium">Weight</th>
                <th className="px-4 py-2.5 font-medium">Live</th>
              </tr>
            </thead>
            <tbody>
              {data.rules.map((r) => {
                const pass = r.winRate > data.threshold;
                return (
                  <tr
                    key={r.key}
                    className={`border-b border-edge/60 transition-colors hover:bg-panel2/70 ${
                      pass ? "" : "bg-down/[0.04]"
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-[11px] text-mute">{r.num}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[12.5px] font-semibold text-bone">{r.key}</span>
                        <span className="text-[12.5px] text-bone/90">{r.name}</span>
                        {!pass && <Chip tone="down">below gate</Chip>}
                      </div>
                      <p className="mt-1 max-w-lg text-[11px] leading-snug text-mute">{r.description}</p>
                      <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-mute/70">{r.exposure}</p>
                    </td>
                    <td className="tnum px-4 py-3 text-[12px] text-bone">{r.trades}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span
                          className={`tnum w-14 text-[13px] font-semibold ${pass ? "text-up" : "text-down"}`}
                        >
                          {(r.winRate * 100).toFixed(1)}%
                        </span>
                        <div className="h-1.5 w-24 bg-edge">
                          <div
                            className={`h-full ${pass ? "bg-up" : "bg-down"}`}
                            style={{ width: `${r.winRate * 100}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="tnum px-4 py-3 text-[12px] text-signal">1 : {r.avgRR.toFixed(2)}</td>
                    <td className="tnum px-4 py-3 text-[12px] text-bone/80">−{r.maxDD.toFixed(1)}%</td>
                    <td className="tnum px-4 py-3 text-[12px] text-aqua">{r.profitFactor.toFixed(2)}</td>
                    <td className="tnum px-4 py-3 text-[12px] text-bone">
                      ×{r.weight.toFixed(2)}
                      <span
                        className={`ml-1 text-[10px] ${r.weight >= 1 ? "text-up" : "text-down"}`}
                      >
                        {r.weight >= 1 ? "▲" : "▼"}
                        {Math.abs(Math.round((r.weight - 1) * 100))}%
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Switch
                        on={r.enabled}
                        disabled={busy === r.key}
                        onChange={(v) => toggle(r.key, v)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel label="Equity curve — 5-year compounding per formula" right={<span className="text-[10px] uppercase tracking-[0.16em] text-mute">click a legend chip to isolate</span>}>
        <EquityCurve curves={data.curves} rules={data.rules} />
      </Panel>

      <p className="border border-edge bg-coal/60 px-4 py-3 text-[11.5px] leading-relaxed text-mute">
        <span className="text-signal">Methodology note —</span> yfinance 5-year daily bars proxy the
        15-minute opening range with the prior day&apos;s high/low (intraday history older than 60 days
        is not served by free feeds). The live scanner, however, evaluates true 10-minute candles with
        the real opening range, RVOL, EMA/RSI/ADX stack and parent-index alignment.
      </p>
    </div>
  );
}
