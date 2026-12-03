import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { cycleLog, factorWeights, learningRuns, signals } from "@/db/schema";
import { DEFAULT_WEIGHTS, FACTOR_DEFS, type ResolvedSample, type WeightRowInput } from "@/lib/learning";
import type { CycleEvent, LearningRun, Outcome, SignalRecord, Stats, WeightRow } from "@/lib/types";

type SignalRow = typeof signals.$inferSelect;
type WeightDbRow = typeof factorWeights.$inferSelect;

function iso(d: Date | null | undefined): string | null {
  return d ? new Date(d).toISOString() : null;
}

export function toSignalRecord(r: SignalRow): SignalRecord {
  return {
    id: r.id,
    createdAt: iso(r.createdAt) ?? "",
    marketTime: r.marketTime,
    sessionDay: r.sessionDay,
    symbol: r.symbol,
    instrument: r.instrument,
    sector: r.sector,
    type: r.type as SignalRecord["type"],
    direction: r.direction as SignalRecord["direction"],
    call: r.call,
    entry: r.entry,
    target: r.target,
    stopLoss: r.stopLoss,
    horizonMin: r.horizonMin,
    change5: r.change5,
    change10: r.change10,
    volumeRatio: r.volumeRatio,
    vwap: r.vwap,
    rsi: r.rsi,
    score: r.score,
    grade: r.grade,
    factors: r.factors,
    research: r.research,
    spark: r.spark,
    status: r.status,
    outcome: r.outcome as Outcome | null,
    outcomePct: r.outcomePct,
    resolvedAt: iso(r.resolvedAt),
    telegramSent: r.telegramSent,
    telegramSentAt: iso(r.telegramSentAt),
    telegramError: r.telegramError,
    githubSynced: r.githubSynced,
    githubCommit: r.githubCommit,
  };
}

/* ---------------------------------- weights --------------------------------- */

export async function loadWeights(): Promise<WeightRowInput[]> {
  const rows = await db.select().from(factorWeights);
  if (rows.length === 0) {
    const seeded: WeightDbRow[] = FACTOR_DEFS.map((f) => ({
      factor: f.key,
      label: f.label,
      weight: DEFAULT_WEIGHTS[f.key] ?? 0.1,
      samples: 0,
      wins: 0,
      edge: 0,
      updatedAt: new Date(),
    }));
    await db.insert(factorWeights).values(seeded).onConflictDoNothing();
    return seeded.map((s) => ({
      factor: s.factor,
      label: s.label,
      weight: s.weight,
      samples: 0,
      wins: 0,
      edge: 0,
    }));
  }
  return rows.map((r) => ({
    factor: r.factor,
    label: r.label,
    weight: r.weight,
    samples: r.samples,
    wins: r.wins,
    edge: r.edge,
  }));
}

export async function saveWeights(rows: WeightRowInput[]): Promise<void> {
  for (const r of rows) {
    await db
      .insert(factorWeights)
      .values({ factor: r.factor, label: r.label, weight: r.weight, samples: r.samples, wins: r.wins, edge: r.edge })
      .onConflictDoUpdate({
        target: factorWeights.factor,
        set: { weight: r.weight, samples: r.samples, wins: r.wins, edge: r.edge, label: r.label, updatedAt: new Date() },
      });
  }
}

export function weightsAsMap(rows: WeightRowInput[]): Record<string, number> {
  return Object.fromEntries(rows.map((r) => [r.factor, r.weight]));
}

export async function listWeights(): Promise<WeightRow[]> {
  const rows = await loadWeights();
  return rows.map((r) => ({ ...r }));
}

/* ---------------------------------- signals --------------------------------- */

export interface NewSignal {
  marketTime: string;
  sessionDay: string;
  symbol: string;
  instrument: string;
  sector: string;
  type: string;
  direction: string;
  call: string;
  entry: number;
  target: number;
  stopLoss: number;
  horizonMin: number;
  change5: number;
  change10: number;
  volumeRatio: number;
  vwap: number;
  rsi: number;
  score: number;
  grade: string;
  factors: Record<string, number>;
  research: SignalRecord["research"];
  spark: number[];
}

export async function insertSignal(data: NewSignal): Promise<SignalRecord> {
  const [row] = await db.insert(signals).values(data).returning();
  return toSignalRecord(row);
}

export async function listSignals(opts: { limit?: number; status?: string; outcome?: string; symbol?: string } = {}): Promise<SignalRecord[]> {
  const conditions = [];
  if (opts.status && opts.status !== "ALL") conditions.push(eq(signals.status, opts.status as SignalRecord["status"]));
  if (opts.outcome && opts.outcome !== "ALL") conditions.push(eq(signals.outcome, opts.outcome as Outcome));
  if (opts.symbol) conditions.push(eq(signals.symbol, opts.symbol.toUpperCase()));
  const rows = await db
    .select()
    .from(signals)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(signals.id))
    .limit(opts.limit ?? 60);
  return rows.map(toSignalRecord);
}

export async function getSignal(id: number): Promise<SignalRecord | null> {
  const rows = await db.select().from(signals).where(eq(signals.id, id)).limit(1);
  return rows[0] ? toSignalRecord(rows[0]) : null;
}

export async function openSignalRows(): Promise<SignalRow[]> {
  return db.select().from(signals).where(eq(signals.status, "OPEN")).orderBy(asc(signals.id)).limit(400);
}

export async function markResolved(id: number, outcome: Outcome, pct: number): Promise<void> {
  await db
    .update(signals)
    .set({ status: "RESOLVED", outcome, outcomePct: pct, resolvedAt: new Date() })
    .where(eq(signals.id, id));
}

export async function markExpired(ids: number[]): Promise<number> {
  if (ids.length === 0) return 0;
  for (const id of ids) {
    await db.update(signals).set({ status: "EXPIRED" }).where(eq(signals.id, id));
  }
  return ids.length;
}

export async function markTelegram(id: number, sent: boolean, error: string | null): Promise<void> {
  await db
    .update(signals)
    .set({ telegramSent: sent, telegramSentAt: sent ? new Date() : null, telegramError: error })
    .where(eq(signals.id, id));
}

export async function markGithub(ids: number[], commit: string): Promise<void> {
  for (const id of ids) {
    await db.update(signals).set({ githubSynced: true, githubCommit: commit }).where(eq(signals.id, id));
  }
}

export async function allSignalsForCsv(limit = 5000): Promise<SignalRecord[]> {
  const rows = await db.select().from(signals).orderBy(asc(signals.id)).limit(limit);
  return rows.map(toSignalRecord);
}

/* -------------------------------- learning --------------------------------- */

export async function addLearningRun(run: Omit<LearningRun, "id" | "ranAt">): Promise<void> {
  await db.insert(learningRuns).values(run);
}

export async function listLearningRuns(limit = 24): Promise<LearningRun[]> {
  const rows = await db.select().from(learningRuns).orderBy(desc(learningRuns.id)).limit(limit);
  return rows.map((r) => ({
    id: r.id,
    ranAt: iso(r.ranAt) ?? "",
    evaluated: r.evaluated,
    winRate: r.winRate,
    avgScore: r.avgScore,
    bestFactor: r.bestFactor,
    worstFactor: r.worstFactor,
    weights: r.weights,
    note: r.note ?? "",
  }));
}

export async function resolvedSamples(limit = 400): Promise<ResolvedSample[]> {
  const rows = await db
    .select()
    .from(signals)
    .where(sql`${signals.status} = 'RESOLVED'`)
    .orderBy(desc(signals.id))
    .limit(limit);
  return rows
    .filter((r) => r.outcome !== null)
    .map((r) => ({ factors: r.factors, outcome: r.outcome as Outcome, score: r.score }));
}

/* --------------------------------- cycles ---------------------------------- */

export async function logCycle(entry: {
  marketTime: string;
  scanned: number;
  momentumHits: number;
  signalsCreated: number;
  breadth: number;
  note: string;
}): Promise<void> {
  await db.insert(cycleLog).values(entry);
  await db.execute(sql`delete from aqme_cycle_log where id not in (select id from aqme_cycle_log order by id desc limit 400)`);
}

export async function listCycles(limit = 24): Promise<CycleEvent[]> {
  const rows = await db.select().from(cycleLog).orderBy(desc(cycleLog.id)).limit(limit);
  return rows.map((r) => ({
    id: r.id,
    at: iso(r.at) ?? "",
    marketTime: r.marketTime,
    scanned: r.scanned,
    momentumHits: r.momentumHits,
    signalsCreated: r.signalsCreated,
    breadth: r.breadth,
    note: r.note ?? "",
  }));
}

/* ---------------------------------- stats ---------------------------------- */

export async function getStats(): Promise<Stats> {
  const rows = await db.select().from(signals).orderBy(desc(signals.id)).limit(2000);
  const resolved = rows.filter((r) => r.status === "RESOLVED");
  const wins = resolved.filter((r) => r.outcome === "WIN").length;
  const losses = resolved.filter((r) => r.outcome === "LOSS").length;
  const scratches = resolved.filter((r) => r.outcome === "SCRATCH").length;
  const symbolCounts = new Map<string, number>();
  const sectorCounts = new Map<string, number>();
  for (const r of rows) {
    symbolCounts.set(r.symbol, (symbolCounts.get(r.symbol) ?? 0) + 1);
    sectorCounts.set(r.sector, (sectorCounts.get(r.sector) ?? 0) + 1);
  }
  const buckets = ["80+ (A+)", "70-80 (A)", "60-70 (B+)", "50-70 (B)", "<50 (C)"];
  const bucketStats = buckets.map((b) => ({ bucket: b, total: 0, wins: 0 }));
  for (const r of resolved) {
    const idx = r.score >= 80 ? 0 : r.score >= 70 ? 1 : r.score >= 60 ? 2 : r.score >= 50 ? 3 : 4;
    bucketStats[idx].total += 1;
    if (r.outcome === "WIN") bucketStats[idx].wins += 1;
  }
  return {
    totalSignals: rows.length,
    resolved: resolved.length,
    wins,
    losses,
    scratches,
    winRate: resolved.length ? Number(((wins / resolved.length) * 100).toFixed(1)) : 0,
    avgScore: rows.length ? Number((rows.reduce((a, r) => a + r.score, 0) / rows.length).toFixed(2)) : 0,
    telegramSent: rows.filter((r) => r.telegramSent).length,
    githubSynced: rows.filter((r) => r.githubSynced).length,
    topSymbols: [...symbolCounts.entries()]
      .map(([symbol, count]) => ({ symbol, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    sectorMix: [...sectorCounts.entries()]
      .map(([sector, count]) => ({ sector, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    scoreBuckets: bucketStats,
  };
}

export async function countUnsynced(): Promise<number> {
  const rows = await db
    .select({ id: signals.id })
    .from(signals)
    .where(and(eq(signals.githubSynced, false), isNull(signals.githubCommit)))
    .limit(5000);
  return rows.length;
}
