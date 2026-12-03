"use client";

import { useState } from "react";
import { Bar, Chip, ErrorBox, Kicker, Loading, Panel, Stat, useApi } from "@/components/ui";

type Rule = {
  key: string;
  num: number;
  name: string;
  winRate: number;
  weight: number;
  enabled: boolean;
  trades: number;
};

type LogRow = {
  id: number;
  symbol: string;
  direction: string;
  entry: number;
  stopLoss: number;
  target1: number;
  target2: number;
  confidence: number;
  formula: string;
  status: string;
  createdAt: string;
  reason: string;
};

type Resp = {
  rules: Rule[];
  log: LogRow[];
  stats: { wins: number; losses: number; open: number; settled: number; winRate: number; payoff: number; expectancy: number };
  weights: Array<{ key: string; name: string; weight: number; winRate: number; enabled: boolean; drift: number }>;
};

const statusTone = (s: string) => (s === "WIN" ? "up" : s === "LOSS" ? "down" : "signal");

export function LearningPanel() {
  const { data, error, loading, reload } = useApi<Resp>("/api/learn", []);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  const evaluate = async () => {
    setBusy(true);
    setResult(null);
    try {
      const r = await fetch("/api/learn", { method: "POST" });
      const j = (await r.json()) as { result: { evaluated: number; wins: number; losses: number; open: number } };
      setResult(
        j.result.evaluated
          ? `${j.result.evaluated} OPEN signal(s) evaluated → ${j.result.wins} WIN, ${j.result.losses} LOSS · ${j.result.open} still open · weights re-ranked`
          : "No OPEN signal has hit its target or stop yet — weights unchanged",
      );
      await reload();
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Panel label="Self-Learning"><Loading label="Reading signals_log.csv" /></Panel>;
  if (error) return <ErrorBox msg={error} />;
  if (!data) return null;

  const st = data.stats;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Panel label="Live performance — self-learning feedback loop">
          <div className="grid grid-cols-2 gap-px bg-edge sm:grid-cols-4">
            {[
              ["WIN", st.wins, "up"],
              ["LOSS", st.losses, "down"],
              ["OPEN", st.open, "signal"],
              ["Win rate", `${st.winRate}%`, st.winRate >= 65 ? "up" : "down"],
            ].map(([l, v, t]) => (
              <div key={l as string} className="bg-coal px-4 py-4">
                <div className="text-[9.5px] uppercase tracking-[0.18em] text-mute">{l}</div>
                <div
                  className={`tnum mt-2 text-3xl font-semibold leading-none ${
                    t === "up" ? "text-up" : t === "down" ? "text-down" : "text-signal"
                  }`}
                >
                  {v}
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-px border-t border-edge bg-edge sm:grid-cols-3">
            <div className="bg-coal px-4 py-3">
              <div className="text-[9.5px] uppercase tracking-[0.18em] text-mute">Payoff ratio</div>
              <div className="tnum mt-1.5 text-lg text-bone">{st.payoff.toFixed(2)}×</div>
            </div>
            <div className="bg-coal px-4 py-3">
              <div className="text-[9.5px] uppercase tracking-[0.18em] text-mute">Expectancy / trade</div>
              <div className="tnum mt-1.5 text-lg text-aqua">{st.expectancy.toFixed(2)} R</div>
            </div>
            <div className="bg-coal px-4 py-3">
              <div className="text-[9.5px] uppercase tracking-[0.18em] text-mute">Settled sample</div>
              <div className="tnum mt-1.5 text-lg text-bone">{st.settled}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-edge px-4 py-3.5">
            <button
              onClick={evaluate}
              disabled={busy}
              className="inline-flex items-center gap-2.5 border border-signal bg-signal px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-ink transition-colors hover:bg-signal/85 disabled:opacity-50"
            >
              <span className={`h-1.5 w-1.5 bg-ink ${busy ? "blink" : ""}`} />
              {busy ? "Evaluating book…" : "Evaluate OPEN signals"}
            </button>
            <a
              href="/api/log"
              download="signals_log.csv"
              className="border border-edge2 px-4 py-2.5 text-[11px] uppercase tracking-[0.18em] text-mute transition-colors hover:border-signal hover:text-signal"
            >
              ↓ Download signals_log.csv
            </a>
            {result && <span className="text-[11.5px] leading-snug text-aqua">{result}</span>}
          </div>
        </Panel>

        <Panel label="Adaptive rule weights — what the engine learned">
          <div className="space-y-3.5 px-4 py-4">
            {data.weights.map((w) => (
              <div key={w.key}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-mono text-[12px] text-bone">
                    {w.key}
                    <span className="ml-2 font-sans text-[11px] text-mute">{w.name}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="tnum text-[12.5px] text-signal">×{w.weight.toFixed(2)}</span>
                    <span
                      className={`tnum text-[10.5px] ${w.drift >= 0 ? "text-up" : "text-down"}`}
                    >
                      {w.drift >= 0 ? "▲" : "▼"}
                      {Math.abs(Math.round(w.drift * 100))}%
                    </span>
                    <Chip tone={w.enabled ? "up" : "down"}>{w.enabled ? "LIVE" : "GATED"}</Chip>
                  </span>
                </div>
                <div className="mt-1.5">
                  <Bar pct={(w.weight / 2.5) * 100} tone={w.weight >= 1 ? "up" : "down"} />
                </div>
                <div className="mt-1 flex justify-between text-[10px] text-mute/80">
                  <span>live WR {(w.winRate * 100).toFixed(1)}%</span>
                  <span>target band ×0.30 – ×2.50</span>
                </div>
              </div>
            ))}
            <p className="border-t border-edge pt-3 text-[11px] leading-relaxed text-mute">
              WIN zyada → us formula ka weightage badhta hai (confidence boost), LOSS zyada → weight
              ghata kar us rule ko throttle kiya jaata hai. Weights har evaluation par dobara rank
              hote hain.
            </p>
          </div>
        </Panel>
      </div>

      <Panel
        label="signals_log.csv — GitHub repository mirror"
        right={
          <div className="flex items-center gap-3 text-[10px] uppercase tracking-[0.14em] text-mute">
            <span className="hidden sm:inline">main · commits via PyGithub</span>
            <Chip tone="aqua">{data.log.length} rows</Chip>
          </div>
        }
      >
        <div className="max-h-[520px] overflow-auto">
          <table className="w-full min-w-[980px] border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-panel2">
              <tr className="border-b border-edge text-[9.5px] uppercase tracking-[0.16em] text-mute">
                <th className="px-4 py-2.5 font-medium">timestamp</th>
                <th className="px-4 py-2.5 font-medium">symbol</th>
                <th className="px-4 py-2.5 font-medium">direction</th>
                <th className="px-4 py-2.5 font-medium">entry</th>
                <th className="px-4 py-2.5 font-medium">stop_loss</th>
                <th className="px-4 py-2.5 font-medium">target1</th>
                <th className="px-4 py-2.5 font-medium">target2</th>
                <th className="px-4 py-2.5 font-medium">formula</th>
                <th className="px-4 py-2.5 font-medium">confidence_score</th>
                <th className="px-4 py-2.5 font-medium">status</th>
              </tr>
            </thead>
            <tbody>
              {data.log.map((r) => (
                <tr key={r.id} className="border-b border-edge/50 hover:bg-panel2/60">
                  <td className="tnum whitespace-nowrap px-4 py-2 font-mono text-[10.5px] text-mute">
                    {new Date(r.createdAt).toISOString().replace("T", " ").slice(0, 19)}
                  </td>
                  <td className="px-4 py-2 font-mono text-[12px] text-bone">{r.symbol}</td>
                  <td className={`px-4 py-2 text-[11px] ${r.direction === "BULLISH" ? "text-up" : "text-down"}`}>
                    {r.direction}
                  </td>
                  <td className="tnum px-4 py-2 text-[11px] text-bone">{r.entry.toFixed(2)}</td>
                  <td className="tnum px-4 py-2 text-[11px] text-down">{r.stopLoss.toFixed(2)}</td>
                  <td className="tnum px-4 py-2 text-[11px] text-up">{r.target1.toFixed(2)}</td>
                  <td className="tnum px-4 py-2 text-[11px] text-up">{r.target2.toFixed(2)}</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-aqua">{r.formula}</td>
                  <td className="tnum px-4 py-2 text-[11px] text-signal">{r.confidence}</td>
                  <td className="px-4 py-2">
                    <Chip tone={statusTone(r.status)}>{r.status}</Chip>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-5 md:grid-cols-2">
        <Panel label="Commit log — what PyGithub pushes">
          <ul className="divide-y divide-edge">
            {data.log.slice(0, 6).map((r) => (
              <li key={r.id} className="flex items-start gap-3 px-4 py-3">
                <span className="mt-1 h-2 w-2 shrink-0 bg-signal" />
                <div className="min-w-0">
                  <p className="truncate font-mono text-[11.5px] text-bone">
                    AlphaPulse: log {r.symbol} {r.direction} conf={r.confidence}
                  </p>
                  <p className="mt-0.5 font-mono text-[10.5px] text-mute">
                    {new Date(r.createdAt).toISOString()} · signals_log.csv · status={r.status}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel label="Why the card fired — reason strings on record">
          <div className="max-h-[300px] space-y-3 overflow-auto px-4 py-3.5">
            {data.log.slice(0, 8).map((r) => (
              <div key={r.id} className="border-l-2 border-edge2 pl-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[12px] text-bone">{r.symbol}</span>
                  <Chip tone={statusTone(r.status)}>{r.status}</Chip>
                </div>
                <p className="mt-1 font-mono text-[10.5px] leading-relaxed text-mute">{r.reason}</p>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
