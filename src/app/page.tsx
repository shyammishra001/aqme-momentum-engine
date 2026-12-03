"use client";

import { useCallback, useEffect, useState } from "react";
import { useEngine } from "@/components/EngineContext";
import { Badge, Btn, EmptyState, Meter, Panel, Sparkline, Stat } from "@/components/ui";
import { getJson } from "@/lib/client";
import { compactVolume, inr, pct } from "@/lib/indicators";
import type { Quote, Stats } from "@/lib/types";

function IndexCard({ q }: { q: Quote }) {
  const tone = q.changePct >= 0 ? "long" : "short";
  const vwapTone = q.price >= q.vwap ? "long" : "short";
  return (
    <div className="relative overflow-hidden rounded-lg border border-line bg-ink-850/80 p-3.5 panel-sheen">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-display text-[13px] font-700 tracking-[0.08em] text-chalk">{q.symbol}</div>
          <div className="truncate font-mono text-[9.5px] uppercase tracking-[0.16em] text-fog">{q.name}</div>
        </div>
        <Sparkline data={q.spark} tone={tone} width={104} height={36} />
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <div className="tnum text-[22px] font-600 leading-none text-chalk">{q.price.toLocaleString("en-IN")}</div>
          <div className={`tnum mt-1 text-[12px] font-600 ${tone === "long" ? "text-long" : "text-short"}`}>
            {pct(q.changePct)} · day
          </div>
        </div>
        <div className="text-right">
          <div className="flex flex-col items-end gap-1">
            <Badge tone={Math.abs(q.change5) >= 0.6 ? (q.change5 > 0 ? "long" : "short") : "neutral"}>
              5m {pct(q.change5)}
            </Badge>
            <Badge tone={q.volumeRatio >= 1.6 ? "amber" : "neutral"}>{q.volumeRatio.toFixed(2)}x vol</Badge>
          </div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line-soft pt-2.5">
        <div>
          <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-fog">RSI 14</div>
          <div className={`tnum text-[12px] ${q.rsi >= 60 ? "text-long" : q.rsi <= 40 ? "text-short" : "text-chalk"}`}>
            {q.rsi.toFixed(1)}
          </div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-fog">VWAP</div>
          <div className={`tnum text-[12px] ${vwapTone === "long" ? "text-long" : "text-short"}`}>
            {q.vwap.toLocaleString("en-IN")}
          </div>
        </div>
        <div>
          <div className="font-mono text-[9px] uppercase tracking-[0.16em] text-fog">10m</div>
          <div className={`tnum text-[12px] ${q.change10 >= 0 ? "text-long" : "text-short"}`}>{pct(q.change10)}</div>
        </div>
      </div>
    </div>
  );
}

function stateTone(s: Quote["state"]) {
  if (s === "BREAKOUT") return "long" as const;
  if (s === "BREAKDOWN") return "short" as const;
  if (s === "BUILDING") return "amber" as const;
  return "neutral" as const;
}

function MoverTable({ rows, title, kicker, empty }: { rows: Quote[]; title: string; kicker: string; empty: string }) {
  return (
    <Panel
      kicker={kicker}
      title={title}
      right={<Badge tone="neutral">{rows.length} rows</Badge>}
      bodyClass="p-0"
    >
      {rows.length === 0 ? (
        <div className="p-4">
          <EmptyState title={empty} hint="The scanner re-tests every instrument each minute — bursts appear here the moment volume confirms." />
        </div>
      ) : (
        <div className="max-h-[430px] overflow-auto">
          <table className="w-full border-collapse text-[12px]">
            <thead className="sticky top-0 z-10 bg-ink-900/95 backdrop-blur">
              <tr className="border-b border-line font-mono text-[9.5px] uppercase tracking-[0.16em] text-fog">
                <th className="px-3 py-2 text-left">Instrument</th>
                <th className="px-2 py-2 text-right">LTP</th>
                <th className="px-2 py-2 text-right">5 min</th>
                <th className="px-2 py-2 text-right">10 min</th>
                <th className="px-2 py-2 text-right">Vol x</th>
                <th className="px-2 py-2 text-right">RSI</th>
                <th className="px-2 py-2 text-right">vs VWAP</th>
                <th className="hidden px-2 py-2 text-left md:table-cell">Tape</th>
                <th className="px-3 py-2 text-right">State</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((q) => {
                const dev = (q.price / q.vwap - 1) * 100;
                return (
                  <tr key={q.symbol} className="border-b border-line-soft/70 transition-colors hover:bg-ink-850/70">
                    <td className="px-3 py-1.5">
                      <div className="font-display text-[12.5px] font-600 tracking-wide text-chalk">{q.symbol}</div>
                      <div className="font-mono text-[9px] uppercase tracking-[0.14em] text-fog/80">
                        {q.sector} · {q.type === "INDEX" ? "index" : "equity"}
                      </div>
                    </td>
                    <td className="tnum px-2 py-1.5 text-right text-chalk">{q.price.toLocaleString("en-IN")}</td>
                    <td className={`tnum px-2 py-1.5 text-right font-600 ${q.change5 >= 0 ? "text-long" : "text-short"}`}>
                      {pct(q.change5)}
                    </td>
                    <td className={`tnum px-2 py-1.5 text-right ${q.change10 >= 0 ? "text-long" : "text-short"}`}>
                      {pct(q.change10)}
                    </td>
                    <td className={`tnum px-2 py-1.5 text-right ${q.volumeRatio >= 2.4 ? "text-amber-signal font-600" : "text-fog"}`}>
                      {q.volumeRatio.toFixed(2)}x
                    </td>
                    <td className={`tnum px-2 py-1.5 text-right ${q.rsi >= 60 ? "text-long" : q.rsi <= 40 ? "text-short" : "text-chalk"}`}>
                      {q.rsi.toFixed(0)}
                    </td>
                    <td className={`tnum px-2 py-1.5 text-right ${dev >= 0 ? "text-long" : "text-short"}`}>{pct(dev)}</td>
                    <td className="hidden px-2 py-1.5 md:table-cell">
                      <Sparkline data={q.spark} tone={q.change5 >= 0 ? "long" : "short"} width={92} height={26} />
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <Badge tone={stateTone(q.state)}>{q.state}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export default function DashboardPage() {
  const { snapshot, running, setRunning, forceCycle, newSignalTick } = useEngine();
  const [stats, setStats] = useState<Stats | null>(null);

  const loadStats = useCallback(async () => {
    try {
      const res = await getJson<{ stats: Stats }>("/api/signals?limit=1");
      setStats(res.stats);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats, newSignalTick]);

  useEffect(() => {
    const t = setInterval(() => void loadStats(), 9000);
    return () => clearInterval(t);
  }, [loadStats]);

  const indices = snapshot?.indices ?? [];
  const radar = snapshot?.radar ?? [];
  const movers = snapshot?.movers ?? [];
  const tape = snapshot?.actions ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-signal/85">Module 01</div>
          <h1 className="font-display text-[26px] font-700 leading-tight tracking-[0.02em] text-chalk">
            Multi-Asset Live Scanner
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-fog">
            Every minute-bar of {snapshot?.universeSize ?? 0} NSE instruments plus NIFTY 50, BANKNIFTY and FINNIFTY is
            re-tested for sharp 5–10 minute momentum ({`≥`}2% impulse or a sudden volume breakout). Detections are pushed
            straight into the root-cause research engine.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Btn variant={running ? "ghost" : "primary"} onClick={() => setRunning(!running)}>
            {running ? "pause scanner" : "resume scanner"}
          </Btn>
          <Btn variant="primary" onClick={() => void forceCycle(3)}>
            fast-forward 3 min
          </Btn>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Signals today" value={stats?.totalSignals ?? 0} sub={`${stats?.resolved ?? 0} resolved`} tone="amber" />
        <Stat
          label="System win rate"
          value={`${(stats?.winRate ?? 0).toFixed(1)}%`}
          sub={`${stats?.wins ?? 0}W / ${stats?.losses ?? 0}L / ${stats?.scratches ?? 0}S`}
          tone={(stats?.winRate ?? 0) >= 55 ? "long" : "short"}
        />
        <Stat label="Telegram pushed" value={stats?.telegramSent ?? 0} sub="auto + manual" tone="aqua" />
        <Stat label="GitHub rows logged" value={stats?.githubSynced ?? 0} sub="signals_log.csv" tone="violet" />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {indices.map((q) => (
          <IndexCard key={q.symbol} q={q} />
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
        <MoverTable
          rows={radar.length > 0 ? radar : movers.slice(0, 10)}
          kicker="momentum radar"
          title={radar.length > 0 ? "Live detection queue (this minute)" : "Leading movers — no burst qualified yet"}
          empty="No momentum burst qualified this minute"
        />
        <div className="space-y-4">
          <Panel kicker="event tape" title="Autonomous activity log" right={<Badge tone={running ? "long" : "neutral"}>{running ? "streaming" : "paused"}</Badge>}>
            <div className="max-h-[300px] space-y-1 overflow-auto pr-1">
              {tape.length === 0 && <div className="py-6 text-center font-mono text-[11px] text-fog">waiting for the first cycle…</div>}
              {tape.map((line, i) => {
                const tone = line.includes("SIGNAL")
                  ? "text-amber-signal"
                  : line.includes("RESOLVED")
                    ? line.includes("WIN")
                      ? "text-long"
                      : "text-short"
                    : line.includes("TELEGRAM")
                      ? "text-aqua"
                      : line.includes("GITHUB")
                        ? "text-violet-sig"
                        : "text-fog";
                return (
                  <div key={`${line}-${i}`} className="rise tnum border-l border-line-soft pl-2 text-[11px] leading-relaxed">
                    <span className={tone}>{line}</span>
                  </div>
                );
              })}
            </div>
          </Panel>

          <Panel kicker="scanner heartbeat" title="Cycle throughput" bodyClass="p-0">
            <div className="max-h-[190px] overflow-auto">
              <table className="w-full text-[11.5px]">
                <thead className="sticky top-0 bg-ink-900/95">
                  <tr className="border-b border-line font-mono text-[9px] uppercase tracking-[0.16em] text-fog">
                    <th className="px-3 py-1.5 text-left">Clock</th>
                    <th className="px-2 py-1.5 text-right">Scanned</th>
                    <th className="px-2 py-1.5 text-right">Hits</th>
                    <th className="px-2 py-1.5 text-right">Signals</th>
                    <th className="px-2 py-1.5 text-right">Breadth</th>
                    <th className="px-3 py-1.5 text-left">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {(snapshot?.cycles ?? []).slice(0, 12).map((c) => (
                    <tr key={c.id} className="border-b border-line-soft/60">
                      <td className="tnum px-3 py-1.5 text-chalk">{c.marketTime}</td>
                      <td className="tnum px-2 py-1.5 text-right text-fog">{c.scanned}</td>
                      <td className="tnum px-2 py-1.5 text-right text-amber-signal">{c.momentumHits}</td>
                      <td className="tnum px-2 py-1.5 text-right text-long">{c.signalsCreated}</td>
                      <td className="tnum px-2 py-1.5 text-right text-fog">{c.breadth.toFixed(1)}%</td>
                      <td className="px-3 py-1.5 text-[10.5px] text-fog/85">{c.note}</td>
                    </tr>
                  ))}
                  {(snapshot?.cycles ?? []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-5 text-center font-mono text-[11px] text-fog">
                        no cycles recorded yet
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel kicker="signal quality" title="Win rate by score bucket">
            {(stats?.scoreBuckets ?? []).map((b) => (
              <div key={b.bucket} className="mb-2.5 last:mb-0">
                <Meter
                  value={b.total ? b.wins / b.total : 0}
                  tone={b.total && b.wins / b.total >= 0.55 ? "long" : "amber"}
                  label={`${b.bucket} · ${b.wins}/${b.total}`}
                />
              </div>
            ))}
            {stats && stats.totalSignals === 0 && (
              <p className="text-[12px] text-fog">Signals resolve 15 market-minutes after entry; the learning loop then grades every score bucket.</p>
            )}
          </Panel>
        </div>
      </div>

      <MoverTable rows={movers} kicker="universe sweep" title="Top 20 by |5-min move| × volume surge" empty="Universe is quiet" />

      <Panel kicker="coverage" title="Instruments under continuous surveillance" bodyClass="p-0">
        <div className="grid grid-cols-2 gap-px bg-line-soft/60 sm:grid-cols-4 lg:grid-cols-8">
          {(snapshot?.movers ?? []).slice(0, 16).map((q) => (
            <div key={q.symbol} className="bg-ink-900 px-3 py-2">
              <div className="font-display text-[12px] font-600 tracking-wide text-chalk">{q.symbol}</div>
              <div className="tnum text-[10.5px] text-fog">
                {inr(q.price, q.price > 5000 ? 0 : 2)} · {compactVolume(q.volumeRatio * 1000)}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
