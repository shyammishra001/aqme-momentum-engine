"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Btn, Meter, Panel, Stat, EmptyState } from "@/components/ui";
import { getJson, postJson, timeAgo } from "@/lib/client";
import type { LearningRun, Stats, WeightRow } from "@/lib/types";

interface FactorDef {
  key: string;
  label: string;
  hint: string;
}

interface WeightsResponse {
  weights: WeightRow[];
  runs: LearningRun[];
  stats: Stats;
  defs: FactorDef[];
  defaults?: Record<string, number>;
}

export default function LearningPage() {
  const [data, setData] = useState<WeightsResponse | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getJson<WeightsResponse>("/api/weights");
      setData(res);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 12000);
    return () => clearInterval(t);
  }, [load]);

  const runNow = async () => {
    setBusy(true);
    setNote(null);
    try {
      const res = await postJson<WeightsResponse & { note: string }>("/api/learn");
      setNote(res.note);
      setData(res);
    } catch (err) {
      setNote(err instanceof Error ? err.message : "learning run failed");
    } finally {
      setBusy(false);
    }
  };

  const weights = data?.weights ?? [];
  const stats = data?.stats;
  const maxWeight = Math.max(0.001, ...weights.map((w) => w.weight));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-signal/85">Module 04</div>
          <h1 className="font-display text-[26px] font-700 leading-tight tracking-[0.02em] text-chalk">
            Autonomous Self-Learning Lab
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-fog">
            Signals resolve against their target and stop 15 market-minutes after entry. The loop then measures how each
            factor separated winners from losers and re-weights the scoring model — the engine literally re-tunes itself
            between scans.
          </p>
        </div>
        <Btn variant="primary" size="md" loading={busy} onClick={() => void runNow()}>
          run learning cycle now
        </Btn>
      </div>

      {note && (
        <div className="rounded border border-amber-signal/35 bg-amber-signal/8 px-3 py-2 text-[12px] leading-relaxed text-amber-signal">
          {note}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Signals learned from" value={stats?.resolved ?? 0} sub={`${stats?.totalSignals ?? 0} generated`} tone="amber" />
        <Stat label="Win rate" value={`${(stats?.winRate ?? 0).toFixed(1)}%`} sub={`${stats?.wins ?? 0}W · ${stats?.losses ?? 0}L · ${stats?.scratches ?? 0}S`} tone={(stats?.winRate ?? 0) >= 55 ? "long" : "short"} />
        <Stat label="Avg model score" value={(stats?.avgScore ?? 0).toFixed(1)} sub="higher = stricter gate" tone="aqua" />
        <Stat label="Learning runs" value={data?.runs.length ?? 0} sub="auto + manual" tone="violet" />
        <Stat label="Heaviest factor" value={weights.length ? weights.slice().sort((a, b) => b.weight - a.weight)[0].label.split(" ")[0] : "—"} sub={weights.length ? `${(weights.slice().sort((a, b) => b.weight - a.weight)[0].weight * 100).toFixed(1)}% of the score` : ""} tone="long" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <Panel
          kicker="adaptive weight matrix"
          title="Live factor weights vs seeded priors"
          right={<Badge tone="amber">{weights.length} factors</Badge>}
        >
          {weights.length === 0 ? (
            <EmptyState title="Weights not seeded yet" hint="Run one learning cycle to initialise the matrix." />
          ) : (
            <div className="space-y-3">
              {weights.map((w) => {
                const prior = data?.defaults?.[w.factor] ?? 0.1;
                const drift = ((w.weight - prior) / prior) * 100;
                const hint = data?.defs?.find((f) => f.key === w.factor)?.hint ?? "";
                return (
                  <div key={w.factor} className="rounded border border-line bg-ink-850/60 p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="font-display text-[13px] font-600 tracking-wide text-chalk">{w.label}</span>
                        <span className="ml-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-fog">{w.factor}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={drift > 4 ? "long" : drift < -4 ? "short" : "neutral"}>
                          {drift >= 0 ? "+" : ""}
                          {drift.toFixed(1)}% vs prior
                        </Badge>
                        <span className="tnum text-[13px] font-600 text-amber-signal">{(w.weight * 100).toFixed(1)}%</span>
                      </div>
                    </div>
                    <div className="mt-2">
                      <Meter value={w.weight} max={maxWeight} tone={drift >= 0 ? "long" : "short"} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-fog">
                      <span>{hint}</span>
                      <span className="tnum">
                        edge {w.edge >= 0 ? "+" : ""}
                        {w.edge.toFixed(3)} · {w.samples} samples · {w.wins} wins
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel kicker="reinforcement log" title="Learning runs" bodyClass="p-0">
            {(data?.runs ?? []).length === 0 ? (
              <div className="p-4">
                <EmptyState title="No learning run yet" hint="Once the first batch of signals resolves, the engine tunes weights automatically every 8 cycles." />
              </div>
            ) : (
              <div className="max-h-[420px] space-y-0 overflow-auto">
                {(data?.runs ?? []).map((run) => (
                  <div key={run.id} className="border-b border-line-soft/70 px-3 py-2.5 last:border-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="tnum font-mono text-[10px] uppercase tracking-[0.14em] text-fog">
                        #{run.id} · {timeAgo(run.ranAt)}
                      </span>
                      <div className="flex gap-1.5">
                        <Badge tone={run.winRate >= 55 ? "long" : "short"}>{run.winRate.toFixed(0)}% win</Badge>
                        <Badge tone="neutral">{run.evaluated} samples</Badge>
                      </div>
                    </div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-chalk/85">{run.note}</p>
                    <div className="tnum mt-1 font-mono text-[10px] text-fog/80">
                      boosted: {run.bestFactor} · penalised: {run.worstFactor}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel kicker="calibration" title="Win rate by model score">
            {(stats?.scoreBuckets ?? []).map((b) => {
              const rate = b.total ? b.wins / b.total : 0;
              return (
                <div key={b.bucket} className="mb-3 last:mb-0">
                  <Meter value={rate} tone={rate >= 0.6 ? "long" : rate >= 0.45 ? "amber" : "short"} label={`${b.bucket} · ${b.wins}/${b.total}`} />
                </div>
              );
            })}
            <p className="mt-3 text-[11.5px] leading-relaxed text-fog">
              If the highest score bucket does not win the most often, the gate is mis-calibrated — the learner fixes that
              by shifting weight towards the factors that actually separate outcomes.
            </p>
          </Panel>

          <Panel kicker="concentration" title="Where signals come from">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">Top symbols</div>
                <div className="mt-2 space-y-1.5">
                  {(stats?.topSymbols ?? []).map((t) => (
                    <div key={t.symbol} className="flex items-center justify-between gap-2">
                      <span className="font-display text-[12px] tracking-wide text-chalk">{t.symbol}</span>
                      <span className="tnum text-[11px] text-amber-signal">{t.count}</span>
                    </div>
                  ))}
                  {(stats?.topSymbols ?? []).length === 0 && <span className="text-[11.5px] text-fog">no data yet</span>}
                </div>
              </div>
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">Sector mix</div>
                <div className="mt-2 space-y-1.5">
                  {(stats?.sectorMix ?? []).map((t) => (
                    <div key={t.sector} className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] text-chalk">{t.sector}</span>
                      <span className="tnum text-[11px] text-aqua">{t.count}</span>
                    </div>
                  ))}
                  {(stats?.sectorMix ?? []).length === 0 && <span className="text-[11.5px] text-fog">no data yet</span>}
                </div>
              </div>
            </div>
          </Panel>
        </div>
      </div>

      <Panel kicker="how the loop closes" title="Autonomy contract">
        <div className="grid gap-3 md:grid-cols-4">
          {[
            { n: "01", t: "Detect", d: "Every 1-minute bar of the universe is tested for ≥2% (5m) / ≥3% (10m) displacement with ≥2.4x volume." },
            { n: "02", t: "Explain", d: "Volume, VWAP, RSI, breadth, micro-trend, liquidity and a catalyst hypothesis are fused into a weighted score." },
            { n: "03", t: "Resolve", d: "15 market-minutes later the position is marked to target/stop and graded WIN, LOSS or SCRATCH." },
            { n: "04", t: "Re-tune", d: "Factor edge = mean(factor | winners) − mean(factor | losers); weights move with a 0.42 learning rate and renormalise." },
          ].map((s) => (
            <div key={s.n} className="rounded border border-line bg-ink-850/60 p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-amber-signal">{s.n}</div>
              <div className="mt-1 font-display text-[14px] font-600 tracking-wide text-chalk">{s.t}</div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-fog">{s.d}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}
