/**
 * Signal construction, live scan, GitHub-CSV mirror and the adaptive
 * self-learning evaluator. All mutations go through Postgres (Drizzle);
 * the CSV produced here is byte-identical to the signals_log.csv committed
 * by github_logger.py in the Streamlit deliverable.
 */
import { and, asc, desc, eq, gt, inArray, lte } from "drizzle-orm";
import { db } from "@/db";
import { bars, news, rules, signals, type BarRow, type SignalRow } from "@/db/schema";
import {
  detectDirection,
  ruleDetail,
  type Confirms,
  UNIVERSE,
  type Meta,
  type Enriched,
} from "@/lib/market";

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export type SignalDraft = {
  symbol: string;
  name: string;
  direction: "BULLISH" | "BEARISH";
  instrument: string;
  entry: number;
  stopLoss: number;
  target1: number;
  target2: number;
  confidence: number;
  formula: string;
  reason: string;
  confirmations: Confirms;
};

type WeightRow = { key: string; winRate: number; weight: number; enabled: boolean };

/** Mean backtest accuracy of the rules that are switched on. */
export function activeAccuracy(list: WeightRow[]) {
  const on = list.filter((r) => r.enabled);
  if (!on.length) return 0.65;
  return on.reduce((s, r) => s + r.winRate, 0) / on.length;
}

export function buildSignal(args: {
  meta: Meta;
  bar: Enriched;
  prev: Enriched;
  indexBar?: Enriched;
  catalyst?: { headline: string; sentiment: string } | undefined;
  rulesList: WeightRow[];
}): SignalDraft | null {
  const { meta, bar, prev, indexBar, catalyst, rulesList } = args;
  const direction = detectDirection(bar);
  const d = ruleDetail(bar, prev, indexBar, direction);

  const confirms: Confirms = {
    technical: d.r1 && d.r3,
    volume: d.r2,
    indexAlign: d.r4,
    catalyst: Boolean(catalyst),
  };
  if (!confirms.technical || !confirms.volume || !confirms.indexAlign || !confirms.catalyst) {
    return null;
  }

  const bull = direction === "BULLISH";
  const entry = bar.close;
  const sl = bull ? entry - 1.2 * bar.atr : entry + 1.2 * bar.atr;
  const t1 = bull ? entry + 1.5 * bar.atr : entry - 1.5 * bar.atr;
  const t2 = bull ? entry + 2.6 * bar.atr : entry - 2.6 * bar.atr;

  const acc = activeAccuracy(rulesList);
  const distPct = Math.abs((bar.close - bar.vwap) / bar.vwap);
  const newsScore = catalyst ? (catalyst.sentiment === direction.slice(0, 8) ? 1 : 0.65) : 0;
  const strength =
    0.4 * clamp(bar.rvol / 4, 0, 1) +
    0.25 * clamp(distPct / 0.012, 0, 1) +
    0.2 * clamp(bar.adx / 40, 0, 1) +
    0.15 * newsScore;
  const idxStrength = indexBar && indexBar.adx > 25 ? 4 : 0;
  const confidence = Math.round(clamp(52 + 22 * acc + 14 * strength + idxStrength, 55, 96));

  const parentName = meta.parent;
  const idxTrend = indexBar
    ? indexBar.close > indexBar.ema21
      ? "bullish"
      : "bearish"
    : "flat";
  const idxChg = indexBar
    ? (((indexBar.close - indexBar.open) / indexBar.open) * 100).toFixed(2)
    : "0.00";

  const stack = bull ? "EMA9>EMA21>EMA50" : "EMA9<EMA21<EMA50";
  const trigger = bull
    ? `Price ${bar.close} > VWAP ${bar.vwap} & 15-min OR high ${bar.orHigh}`
    : `Price ${bar.close} < VWAP ${bar.vwap} & 15-min OR low ${bar.orLow}`;

  const rsiBand = bull ? "58–75 band, overbought-trap filter" : "15–45 band, oversold-trap filter";
  const reason = [
    `${bar.rvol.toFixed(1)}× RVOL (10m vs 20-period avg) — abnormal volume surge`,
    `${trigger} ${bull ? "breakout" : "breakdown"}`,
    `${stack} + RSI ${bar.rsi.toFixed(0)} (${rsiBand}) + ADX ${bar.adx.toFixed(0)} > 22`,
    `${parentName} ${idxTrend} (${idxChg}%) — index & sector alignment`,
    catalyst ? `Catalyst: ${catalyst.headline}` : "Catalyst: sector momentum",
  ].join(" · ");

  return {
    symbol: meta.symbol,
    name: meta.name,
    direction,
    instrument: bull ? "CE / EQ (BUY)" : "PE / EQ (SELL)",
    entry: Math.round(entry * 100) / 100,
    stopLoss: Math.round(sl * 100) / 100,
    target1: Math.round(t1 * 100) / 100,
    target2: Math.round(t2 * 100) / 100,
    confidence,
    formula: "R1+R2+R3+R4",
    reason,
    confirmations: confirms,
  };
}

/* ---------------------------------------------------------------- scanning */

export type ScanResult = { inserted: SignalRow[]; scanned: number; skipped: number };

export async function runScan(): Promise<ScanResult> {
  const ruleRows = (await db.select().from(rules)) as WeightRow[];
  const metaBySym = new Map(UNIVERSE.map((m) => [m.symbol, m]));

  const stockSyms = UNIVERSE.filter((m) => m.kind === "STOCK").map((m) => m.symbol);
  const lastBars = (await db
    .select()
    .from(bars)
    .where(inArray(bars.symbol, stockSyms))
    .orderBy(asc(bars.symbol), desc(bars.ts))) as BarRow[];

  const bySym = new Map<string, BarRow[]>();
  for (const b of lastBars) {
    const arr = bySym.get(b.symbol) ?? [];
    if (arr.length < 2) arr.push(b);
    bySym.set(b.symbol, arr);
  }

  const idxSyms = ["NIFTY 50", "BANKNIFTY", "FINNIFTY"];
  const idxRows = (await db
    .select()
    .from(bars)
    .where(inArray(bars.symbol, idxSyms))
    .orderBy(asc(bars.symbol), desc(bars.ts))) as BarRow[];
  const idxLast = new Map<string, BarRow>();
  for (const r of idxRows) if (!idxLast.has(r.symbol)) idxLast.set(r.symbol, r);

  const recentNews = await db
    .select()
    .from(news)
    .orderBy(desc(news.publishedAt))
    .limit(60);
  const newsBySym = new Map<string, (typeof recentNews)[number]>();
  for (const n of recentNews) if (!newsBySym.has(n.symbol)) newsBySym.set(n.symbol, n);

  const openRows = await db.select().from(signals).where(eq(signals.status, "OPEN"));
  const openSyms = new Set(openRows.map((s) => s.symbol));

  const cast = (b: BarRow): Enriched => ({
    ts: b.ts,
    open: b.open,
    high: b.high,
    low: b.low,
    close: b.close,
    volume: b.volume,
    vwap: b.vwap,
    ema9: b.ema9,
    ema21: b.ema21,
    ema50: b.ema50,
    rsi: b.rsi,
    adx: b.adx,
    atr: b.atr,
    rvol: b.rvol,
    orHigh: b.orHigh,
    orLow: b.orLow,
  });

  const drafts: SignalDraft[] = [];
  let scanned = 0;
  for (const sym of stockSyms) {
    const pair = bySym.get(sym);
    if (!pair || pair.length < 2) continue;
    scanned++;
    if (openSyms.has(sym)) continue;
    const meta = metaBySym.get(sym)!;
    const indexBar = idxLast.get(meta.parent);
    const hit = newsBySym.get(sym);
    const draft = buildSignal({
      meta,
      bar: cast(pair[0]),
      prev: cast(pair[1]),
      indexBar: indexBar ? cast(indexBar) : undefined,
      catalyst: hit ? { headline: hit.headline, sentiment: hit.sentiment } : undefined,
      rulesList: ruleRows,
    });
    if (draft) drafts.push(draft);
  }

  const inserted = drafts.length
    ? await db.insert(signals).values(drafts).returning()
    : [];

  return { inserted, scanned, skipped: scanned - drafts.length };
}

/* --------------------------------------------------- self-learning evaluator */

export async function evaluateOpen(): Promise<{
  evaluated: number;
  wins: number;
  losses: number;
  open: number;
}> {
  const openRows = await db.select().from(signals).where(eq(signals.status, "OPEN"));
  const syms = [...new Set(openRows.map((s) => s.symbol))];
  const rows = syms.length
    ? ((await db
        .select()
        .from(bars)
        .where(inArray(bars.symbol, syms))
        .orderBy(asc(bars.symbol), asc(bars.ts))) as BarRow[])
    : [];

  const bySym = new Map<string, BarRow[]>();
  for (const r of rows) {
    const a = bySym.get(r.symbol) ?? [];
    a.push(r);
    bySym.set(r.symbol, a);
  }

  let wins = 0;
  let losses = 0;
  for (const s of openRows) {
    const series = bySym.get(s.symbol) ?? [];
    const since = s.createdAt.getTime();
    let outcome: "WIN" | "LOSS" | null = null;
    let closedAt: Date | null = null;
    for (const b of series) {
      const t = b.ts * 60000;
      if (t < since) continue;
      const hitSL = s.direction === "BULLISH" ? b.low <= s.stopLoss : b.high >= s.stopLoss;
      const hitT = s.direction === "BULLISH" ? b.high >= s.target1 : b.low <= s.target1;
      if (hitSL) {
        outcome = "LOSS";
        closedAt = new Date(t);
        break;
      }
      if (hitT) {
        outcome = "WIN";
        closedAt = new Date(t);
        break;
      }
    }
    if (!outcome) continue;
    await db
      .update(signals)
      .set({ status: outcome, closedAt })
      .where(eq(signals.id, s.id));
    if (outcome === "WIN") wins++;
    else losses++;
  }

  // Adaptive weighting: every formula segment in the signal gets nudged.
  const ruleRows = await db.select().from(rules);
  const delta = (r: (typeof ruleRows)[number], sign: 1 | -1) => {
    const next = Math.max(0.3, Math.min(2.5, r.weight + (sign > 0 ? 0.07 : -0.05)));
    const liveTotal = wins + losses;
    const blended =
      liveTotal > 0
        ? (r.trades * r.winRate + (sign > 0 ? wins : losses) * 0.9) / (r.trades + liveTotal * 0.9)
        : r.winRate;
    return { weight: next, winRate: Math.round(clamp(blended, 0.4, 0.95) * 1000) / 1000 };
  };

  // Only touch the formulas that actually produced these outcomes.
  const touched = new Set<string>();
  for (const s of openRows) {
    for (const k of s.formula.split("+")) touched.add(k.trim());
  }
  for (const r of ruleRows) {
    if (!touched.has(r.key) && touched.size) continue;
    const sign: 1 | -1 = wins >= losses ? 1 : -1;
    const patch = delta(r, sign);
    await db
      .update(rules)
      .set({ ...patch, enabled: patch.winRate > 0.65 })
      .where(eq(rules.key, r.key));
  }

  const remaining = await db
    .select()
    .from(signals)
    .where(eq(signals.status, "OPEN"));

  return { evaluated: openRows.length, wins, losses, open: remaining.length };
}

/* --------------------------------------------------------------- csv mirror */

export const CSV_HEADER =
  "timestamp,symbol,direction,instrument,entry,stop_loss,target1,target2,formula,confidence_score,status,reason";

function esc(v: string) {
  return `"${v.replace(/"/g, '""')}"`;
}

export function toCSV(rows: SignalRow[]) {
  const lines = rows.map((s) =>
    [
      s.createdAt.toISOString(),
      s.symbol,
      s.direction,
      s.instrument,
      s.entry.toFixed(2),
      s.stopLoss.toFixed(2),
      s.target1.toFixed(2),
      s.target2.toFixed(2),
      s.formula,
      String(s.confidence),
      s.status,
      esc(s.reason),
    ].join(","),
  );
  return [CSV_HEADER, ...lines].join("\n");
}

export async function logRows(limit = 500) {
  return db
    .select()
    .from(signals)
    .orderBy(desc(signals.createdAt))
    .limit(limit);
}

export async function logRowsForSymbol(sym: string) {
  return db
    .select()
    .from(signals)
    .where(eq(signals.symbol, sym))
    .orderBy(desc(signals.createdAt));
}

export { and, gt, lte, type SignalRow };
