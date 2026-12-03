import type { Candidate } from "@/lib/simulator";
import type { Direction, FactorRow, Outcome } from "@/lib/types";
import { clamp, round } from "@/lib/indicators";
import { hypothesiseCatalyst } from "@/lib/research";

export interface FactorDef {
  key: string;
  label: string;
  hint: string;
}

export const FACTOR_DEFS: FactorDef[] = [
  { key: "momentum", label: "Momentum impulse", hint: "5-min / 10-min percentage displacement" },
  { key: "volume", label: "Volume surge", hint: "Current 1-min volume vs 20-min average" },
  { key: "vwap", label: "VWAP alignment", hint: "Distance of price from the day's VWAP" },
  { key: "rsi", label: "RSI quality", hint: "60-80 long zone / 20-40 short zone" },
  { key: "catalyst", label: "Catalyst strength", hint: "Root-cause hypothesis confidence" },
  { key: "breadth", label: "Breadth alignment", hint: "Sector basket + index participation" },
  { key: "trend", label: "Micro-trend", hint: "Price vs 20-minute EMA" },
  { key: "liquidity", label: "Liquidity headroom", hint: "Tradable volume + circuit distance" },
];

export const DEFAULT_WEIGHTS: Record<string, number> = {
  momentum: 0.22,
  volume: 0.2,
  vwap: 0.14,
  rsi: 0.12,
  catalyst: 0.14,
  breadth: 0.1,
  trend: 0.05,
  liquidity: 0.03,
};

export interface FactorBundle {
  values: Record<string, number>;
  raw: Record<string, string>;
  catalystConfidence: number;
  catalystType: string;
}

export function computeFactors(c: Candidate): FactorBundle {
  const q = c.quote;
  const dir = c.direction;
  const long = dir === "LONG";

  const momentum = clamp(Math.abs(q.change5) / 3.5, 0, 1) * 0.65 + clamp(Math.abs(q.change10) / 5.5, 0, 1) * 0.35;
  const volume = clamp((q.volumeRatio - 1) / 5, 0, 1);
  const vwapDev = (q.price / q.vwap - 1) * 100;
  const vwap = long ? clamp(vwapDev / 1.6, 0, 1) : clamp(-vwapDev / 1.6, 0, 1);

  let rsiScore: number;
  if (long) {
    if (q.rsi >= 60 && q.rsi <= 80) rsiScore = 1;
    else if (q.rsi > 80 && q.rsi <= 85) rsiScore = 0.55;
    else if (q.rsi > 85) rsiScore = 0.28;
    else if (q.rsi >= 52) rsiScore = 0.68;
    else rsiScore = 0.22;
  } else if (q.rsi >= 20 && q.rsi <= 40) rsiScore = 1;
  else if (q.rsi < 20 && q.rsi >= 15) rsiScore = 0.55;
  else if (q.rsi < 15) rsiScore = 0.28;
  else if (q.rsi <= 48) rsiScore = 0.68;
  else rsiScore = 0.22;

  const catalyst = hypothesiseCatalyst(c, dir);
  const breadth = long
    ? clamp(c.sectorBreadth / 100, 0, 1) * 0.7 + clamp((50 + q.changePct * 6) / 100, 0, 1) * 0.3
    : clamp((100 - c.sectorBreadth) / 100, 0, 1) * 0.7 + clamp((50 - q.changePct * 6) / 100, 0, 1) * 0.3;

  const emaDev = (q.price / c.ema20 - 1) * 100;
  const trend = long ? clamp(emaDev / 1.4, 0, 1) : clamp(-emaDev / 1.4, 0, 1);

  const advScore = clamp(Math.log10(Math.max(c.avgBarVolume, 1)) / 7, 0, 1);
  const liquidity = clamp(advScore * (c.nearCircuit ? 0.35 : 1), 0, 1);

  const values = {
    momentum: round(clamp(momentum, 0, 1), 4),
    volume: round(clamp(volume, 0, 1), 4),
    vwap: round(clamp(vwap, 0, 1), 4),
    rsi: round(clamp(rsiScore, 0, 1), 4),
    catalyst: round(clamp(catalyst.confidence / 100, 0, 1), 4),
    breadth: round(clamp(breadth, 0, 1), 4),
    trend: round(clamp(trend, 0, 1), 4),
    liquidity: round(clamp(liquidity, 0, 1), 4),
  };

  const raw: Record<string, string> = {
    momentum: `${q.change5 >= 0 ? "+" : ""}${q.change5.toFixed(2)}% / 5min · ${q.change10 >= 0 ? "+" : ""}${q.change10.toFixed(2)}% / 10min`,
    volume: `${q.volumeRatio.toFixed(2)}x 20-min average`,
    vwap: `${vwapDev >= 0 ? "+" : ""}${vwapDev.toFixed(2)}% vs VWAP ₹${q.vwap.toFixed(2)}`,
    rsi: `RSI ${q.rsi.toFixed(1)} (${long ? "long" : "short"} zone scoring)`,
    catalyst: `${catalyst.label} · ${catalyst.confidence.toFixed(0)}% confidence`,
    breadth: `${c.sectorBreadth.toFixed(0)}% of ${q.sector} basket aligned`,
    trend: `${emaDev >= 0 ? "+" : ""}${emaDev.toFixed(2)}% vs 20-min EMA ₹${c.ema20.toFixed(2)}`,
    liquidity: c.nearCircuit ? "Near circuit limit — exit risk" : `${(c.avgBarVolume / 1000).toFixed(0)}K avg shares / minute`,
  };

  return { values, raw, catalystConfidence: catalyst.confidence, catalystType: catalyst.type };
}

export function scoreOf(values: Record<string, number>, weights: Record<string, number>): {
  score: number;
  rows: FactorRow[];
} {
  let totalWeight = 0;
  let weighted = 0;
  const rows: FactorRow[] = [];
  for (const def of FACTOR_DEFS) {
    const w = weights[def.key] ?? DEFAULT_WEIGHTS[def.key] ?? 0.1;
    const v = values[def.key] ?? 0;
    totalWeight += w;
    weighted += w * v;
    rows.push({
      key: def.key,
      label: def.label,
      value: round(v, 4),
      raw: "",
      weight: round(w, 4),
      contribution: round((w * v) * 100, 2),
    });
  }
  const score = totalWeight > 0 ? (weighted / totalWeight) * 100 : 0;
  // re-express contributions against the final score
  for (const r of rows) r.contribution = round((r.weight * r.value * 100) / (totalWeight || 1), 2);
  return { score: round(score, 2), rows };
}

export function gradeOf(score: number): string {
  if (score >= 80) return "A+";
  if (score >= 72) return "A";
  if (score >= 64) return "B+";
  if (score >= 56) return "B";
  return "C";
}

export interface TradePlan {
  entry: number;
  target: number;
  stop: number;
  horizonMin: number;
  riskReward: number;
  sizing: string;
}

const ASSUMED_CAPITAL = 1_000_000; // ₹10 lakh reference for position sizing
const RISK_PCT = 1; // 1% of capital per signal

export function planFor(c: Candidate, dir: Direction, score: number): TradePlan {
  const entry = c.quote.price;
  const atr = Math.max(c.atrPct, 0.22);
  const riskPct = Math.max(atr * 1.05, 0.45) * (score >= 75 ? 1.1 : 1);
  const rewardPct = riskPct * 2.3;
  const target = dir === "LONG" ? entry * (1 + rewardPct / 100) : entry * (1 - rewardPct / 100);
  const stop = dir === "LONG" ? entry * (1 - riskPct / 100) : entry * (1 + riskPct / 100);
  const riskPerUnit = Math.abs(entry - stop);
  const riskCapital = (ASSUMED_CAPITAL * RISK_PCT) / 100;
  let qty = riskPerUnit > 0 ? Math.floor(riskCapital / riskPerUnit) : 0;
  const lot = Math.max(c.lotSize, 1);
  qty = Math.floor(qty / lot) * lot;
  if (qty === 0) qty = lot;
  return {
    entry: round(entry, 2),
    target: round(target, 2),
    stop: round(stop, 2),
    horizonMin: 15,
    riskReward: round(rewardPct / riskPct, 2),
    sizing: `1% risk (₹${riskCapital.toLocaleString("en-IN")}) → ~${qty.toLocaleString("en-IN")} ${
      c.quote.type === "INDEX" ? "units" : "shares"
    } · stop distance ₹${riskPerUnit.toFixed(2)}`,
  };
}

export function resolveOutcome(
  sig: { direction: Direction; entry: number; target: number; stopLoss: number },
  price: number,
): { outcome: Outcome; pct: number } {
  const long = sig.direction === "LONG";
  const pctMove = long ? (price / sig.entry - 1) * 100 : (sig.entry - price) / sig.entry * 100;
  const targetHit = long ? price >= sig.target : price <= sig.target;
  const stopHit = long ? price <= sig.stopLoss : price >= sig.stopLoss;
  let outcome: Outcome;
  if (stopHit) outcome = "LOSS";
  else if (targetHit) outcome = "WIN";
  else if (pctMove >= 0.35) outcome = "WIN";
  else if (pctMove <= -0.35) outcome = "LOSS";
  else outcome = "SCRATCH";
  return { outcome, pct: round(pctMove, 2) };
}

export interface WeightRowInput {
  factor: string;
  label: string;
  weight: number;
  samples: number;
  wins: number;
  edge: number;
}

export interface ResolvedSample {
  factors: Record<string, number>;
  outcome: Outcome;
  score: number;
}

/** Gradient-style reinforcement: factors that separate winners from losers gain weight. */
export function adaptWeights(
  current: WeightRowInput[],
  samples: ResolvedSample[],
  learningRate = 0.42,
): { rows: WeightRowInput[]; note: string } {
  if (samples.length === 0) return { rows: current, note: "No resolved samples in this batch — weights frozen." };
  const wins = samples.filter((s) => s.outcome === "WIN");
  const losses = samples.filter((s) => s.outcome === "LOSS");
  const rows = current.map((row) => {
    const mean = (set: ResolvedSample[]) =>
      set.length === 0 ? null : set.reduce((a, s) => a + (s.factors[row.factor] ?? 0), 0) / set.length;
    const mw = mean(wins);
    const ml = mean(losses);
    let edge = row.edge;
    if (mw === null && ml === null) {
      // scratch-only batch: no information about this factor, keep the previous read
      edge = 0;
    } else if (mw !== null && ml !== null) edge = mw - ml;
    else if (mw !== null) edge = (mw - row.weight) * 0.5;
    else if (ml !== null) edge = (row.weight - ml) * 0.5;
    // edges live on a 0-1 scale while weights live on a ~0.1 scale — damp the step
    let next = row.weight + learningRate * 0.28 * edge;
    next = clamp(next, 0.03, 0.4);
    return {
      ...row,
      weight: next,
      edge: round(edge, 4),
      samples: row.samples + samples.length,
      wins: row.wins + wins.length,
    };
  });
  const sum = rows.reduce((a, r) => a + r.weight, 0) || 1;
  for (const r of rows) r.weight = round(r.weight / sum, 4);
  // renormalisation drift fix
  const finalSum = rows.reduce((a, r) => a + r.weight, 0);
  rows[0].weight = round(rows[0].weight + (1 - finalSum), 4);
  const best = [...rows].sort((a, b) => b.edge - a.edge)[0];
  const worst = [...rows].sort((a, b) => a.edge - b.edge)[0];
  const winRate = samples.length ? (wins.length / samples.length) * 100 : 0;
  const scratches = samples.length - wins.length - losses.length;
  const worstPhrase = worst.edge < 0 ? `was penalised (edge ${worst.edge.toFixed(3)})` : `gained the least (edge ${worst.edge.toFixed(3)})`;
  return {
    rows,
    note: `Reinforced on ${samples.length} resolved signal(s) — ${wins.length}W / ${losses.length}L / ${scratches}S (${winRate.toFixed(
      0,
    )}% win rate). ${best.label} gained the most weight (edge ${best.edge.toFixed(3)}); ${worst.label} ${worstPhrase}. Weights renormalised to sum 1.0.`,
  };
}

export function scoreBucket(score: number): string {
  if (score >= 80) return "80+ (A+)";
  if (score >= 70) return "70-80 (A)";
  if (score >= 60) return "60-70 (B+)";
  if (score >= 50) return "50-60 (B)";
  return "<50 (C)";
}
