import { getEngine, type Candidate } from "@/lib/simulator";
import { adaptWeights, computeFactors, FACTOR_DEFS, gradeOf, planFor, resolveOutcome, scoreOf } from "@/lib/learning";
import { buildRisks, hypothesiseCatalyst, rsiZone, rsiZoneLabel } from "@/lib/research";
import { compactVolume, round } from "@/lib/indicators";
import {
  addLearningRun,
  allSignalsForCsv,
  countUnsynced,
  insertSignal,
  listCycles,
  loadWeights,
  logCycle,
  markExpired,
  markGithub,
  markResolved,
  markTelegram,
  openSignalRows,
  resolvedSamples,
  saveWeights,
  weightsAsMap,
} from "@/lib/repo";
import { flag, getSettings, num } from "@/lib/settings";
import { buildSignalMessage, sendTelegram } from "@/lib/telegram";
import { ghCommitCsv, ghReadCsv, githubConfigFrom } from "@/lib/github";
import { buildCsv, mergeCsv } from "@/lib/csv";
import type { Direction, Quote, ResearchBreakdown, ScanSnapshot, SignalRecord } from "@/lib/types";

/** Engine cycle at which the autonomous learner last re-tuned the weights. */
let lastLearnCycle = -999;

function minutesBetween(from: string, to: string): number {
  const parse = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  let diff = parse(to) - parse(from);
  if (diff < 0) diff += 375;
  return diff;
}

function headlineFor(c: Candidate, dir: Direction): string {
  const verb = dir === "LONG" ? "surged" : "slumped";
  return `${c.quote.symbol} ${verb} ${Math.abs(c.quote.change5).toFixed(2)}% in 5 minutes on ${c.quote.volumeRatio.toFixed(1)}x volume`;
}

function researchFor(
  c: Candidate,
  dir: Direction,
  factorRows: ReturnType<typeof scoreOf>["rows"],
  raw: Record<string, string>,
  planRaw: ReturnType<typeof planFor>,
): ResearchBreakdown {
  const q = c.quote;
  const catalyst = hypothesiseCatalyst(c, dir);
  const plan = planRaw;
  const vwapDev = (q.price / q.vwap - 1) * 100;
  const summary =
    `${dir === "LONG" ? "Long" : "Short"} momentum setup on ${q.symbol}: ${Math.abs(q.change5).toFixed(2)}% displacement in the 5-minute window, ` +
    `${q.volumeRatio.toFixed(2)}x normal volume, price ${q.price >= q.vwap ? "above" : "below"} VWAP and RSI at ${q.rsi.toFixed(1)}. ` +
    `Root-cause engine attributes the move to "${catalyst.label}" with ${catalyst.confidence.toFixed(0)}% confidence. ` +
    `Trade window ${plan.horizonMin} minutes, entry ${plan.entry}, target ${plan.target}, stop ${plan.stop} (R:R ${plan.riskReward}).`;
  const factorTable = factorRows.map((r) => ({ ...r, raw: raw[r.key] ?? "" }));
  return {
    headline: headlineFor(c, dir),
    summary,
    generatedAt: new Date().toISOString(),
    volumeSurge: {
      ratio: round(q.volumeRatio, 2),
      barVolume: c.barVolume,
      avgVolume: c.avgBarVolume,
      verdict:
        q.volumeRatio >= 4
          ? `Extreme participation — ${compactVolume(c.barVolume)} in one minute vs ${compactVolume(c.avgBarVolume)} average (${q.volumeRatio.toFixed(2)}x). Only institutional-size orders move the book this fast.`
          : q.volumeRatio >= 2.4
            ? `Healthy confirmation — ${q.volumeRatio.toFixed(2)}x the 20-minute average volume (${compactVolume(c.barVolume)} vs ${compactVolume(c.avgBarVolume)}).`
            : `Weak confirmation — only ${q.volumeRatio.toFixed(2)}x average volume; breakout failure probability is elevated.`,
    },
    vwap: {
      value: round(q.vwap, 2),
      position: q.price >= q.vwap ? "ABOVE" : "BELOW",
      deviationPct: round(vwapDev, 2),
      verdict:
        dir === "LONG"
          ? q.price > q.vwap
            ? `Price is ${vwapDev.toFixed(2)}% above VWAP (₹${q.vwap.toFixed(2)}) — buyers are in control of the average cost; VWAP acts as the intraday support for a long.`
            : `Price is below VWAP despite the spike — the move is a bounce inside a weak tape. Treat longs as counter-trend only.`
          : q.price < q.vwap
            ? `Price is ${Math.abs(vwapDev).toFixed(2)}% below VWAP (₹${q.vwap.toFixed(2)}) — sellers own the average cost; VWAP is the ceiling for a short.`
            : `Price is above VWAP despite the fall — this is profit-booking inside an uptrend, not distribution.`,
    },
    rsi: {
      value: round(q.rsi, 1),
      zone: rsiZone(q.rsi),
      verdict: `RSI(14) on 1-minute closes at ${q.rsi.toFixed(1)} — ${rsiZoneLabel(q.rsi, dir)}.`,
    },
    catalyst: {
      type: catalyst.type,
      label: catalyst.label,
      hypothesis: catalyst.hypothesis,
      confidence: catalyst.confidence,
      evidence: catalyst.evidence,
      source: catalyst.source,
    },
    risks: buildRisks(c, dir, plan.riskReward),
    plan: { ...plan },
    factorTable,
  };
}

export interface ScanOutcome {
  snapshot: ScanSnapshot;
  actions: string[];
}

/** Advance the market, detect momentum, create signals, resolve outcomes, auto-notify and auto-commit. */
export async function runScan(cycles = 1): Promise<ScanOutcome> {
  const s = await getSettings();
  const engine = getEngine();
  engine.eventRate = num(s, "eventRate", 0.45) / 100;
  const weightRows = await loadWeights();
  const weights = weightsAsMap(weightRows);
  const actions: string[] = [];

  const detectCfg = {
    move5Threshold: num(s, "scanMove5", 2.0),
    move10Threshold: num(s, "scanMove10", 3.0),
    volRatioThreshold: num(s, "scanVolRatio", 2.4),
  };
  const minScore = num(s, "scanMinScore", 62);
  const cooldown = num(s, "scanCooldownMin", 25);
  const maxOpen = num(s, "scanMaxOpen", 60);

  let last = engine.advance();
  for (let i = 1; i < cycles; i += 1) last = engine.advance();

  const candidates = engine.detect(detectCfg);
  let created = 0;
  const newIds: number[] = [];
  const newRecords: SignalRecord[] = [];

  for (const c of candidates.slice(0, 8)) {
    if (created >= 2) break;
    if (engine.onCooldown(c.quote.symbol)) continue;
    const bundle = computeFactors(c);
    const { score, rows } = scoreOf(bundle.values, weights);
    if (score < minScore) continue;
    const plan = planFor(c, c.direction, score);
    const research = researchFor(c, c.direction, rows, bundle.raw, plan);
    const record = await insertSignal({
      marketTime: engine.marketTime,
      sessionDay: engine.sessionDay,
      symbol: c.quote.symbol,
      instrument: c.quote.name,
      sector: c.quote.sector,
      type: c.quote.type,
      direction: c.direction,
      call: c.direction === "LONG" ? "CALL / BUY" : "PUT / SELL",
      entry: plan.entry,
      target: plan.target,
      stopLoss: plan.stop,
      horizonMin: plan.horizonMin,
      change5: c.quote.change5,
      change10: c.quote.change10,
      volumeRatio: c.quote.volumeRatio,
      vwap: c.quote.vwap,
      rsi: c.quote.rsi,
      score,
      grade: gradeOf(score),
      factors: bundle.values,
      research,
      spark: c.quote.spark.slice(-32),
    });
    engine.setCooldown(c.quote.symbol, cooldown);
    created += 1;
    newIds.push(record.id);
    newRecords.push(record);
    actions.push(
      `${engine.marketTime} · SIGNAL #${record.id} ${record.call} ${record.symbol} @ ${record.entry} (score ${record.score}, grade ${record.grade})`,
    );
  }

  // resolve open signals whose horizon has elapsed in market time
  const open = await openSignalRows();
  const resolvedNow: { factors: Record<string, number>; outcome: "WIN" | "LOSS" | "SCRATCH"; score: number }[] = [];
  const expireIds: number[] = [];
  for (const row of open) {
    const age = minutesBetween(row.marketTime, engine.marketTime);
    const price = engine.priceOf(row.symbol);
    if (price === null) continue;
    if (age >= row.horizonMin) {
      const res = resolveOutcome(
        { direction: row.direction as Direction, entry: row.entry, target: row.target, stopLoss: row.stopLoss },
        price,
      );
      await markResolved(row.id, res.outcome, res.pct);
      resolvedNow.push({ factors: row.factors, outcome: res.outcome, score: row.score });
      actions.push(
        `${engine.marketTime} · RESOLVED #${row.id} ${row.symbol} → ${res.outcome} (${res.pct >= 0 ? "+" : ""}${res.pct.toFixed(2)}%)`,
      );
    } else if (age > 240) {
      expireIds.push(row.id);
    }
  }
  if (expireIds.length) {
    await markExpired(expireIds);
    actions.push(`${engine.marketTime} · EXPIRED ${expireIds.length} stale signal(s) beyond the trading window`);
  }
  if (open.length > maxOpen) {
    const drop = open.slice(0, open.length - maxOpen).map((r) => r.id);
    await markExpired(drop);
    actions.push(`${engine.marketTime} · PRUNED ${drop.length} oldest open signal(s) to keep the desk under ${maxOpen}`);
  }

  // self-learning loop — fires as soon as a batch resolves, throttled by `learnEvery`
  const learnEvery = Math.max(1, Math.round(num(s, "learnEvery", 5)));
  if (flag(s, "autoLearn") && resolvedNow.length > 0 && engine.cycle - lastLearnCycle >= learnEvery) {
    lastLearnCycle = engine.cycle;
    const learn = await runLearning(resolvedNow, true);
    actions.push(`${engine.marketTime} · SELF-LEARNING ${learn}`);
  }

  // Telegram auto-push
  if (flag(s, "telegramAutoSend") && s.telegramBotToken && s.telegramChatId) {
    const minTg = num(s, "telegramMinScore", 64);
    for (const rec of newRecords.filter((r) => r.score >= minTg)) {
      const res = await sendTelegram(s.telegramBotToken, s.telegramChatId, buildSignalMessage(rec));
      await markTelegram(rec.id, res.ok, res.ok ? null : res.error ?? "unknown error");
      actions.push(
        res.ok
          ? `${engine.marketTime} · TELEGRAM pushed signal #${rec.id} (${rec.symbol}) to chat ${s.telegramChatId}`
          : `${engine.marketTime} · TELEGRAM failed for #${rec.id}: ${res.error}`,
      );
    }
  }

  // GitHub CSV persistence
  const commitEvery = Math.max(1, Math.round(num(s, "githubCommitEvery", 6)));
  if (flag(s, "githubAutoCommit") && engine.cycle % commitEvery === 0) {
    const pending = await countUnsynced();
    if (pending > 0) {
      const res = await syncToGithub(false);
      actions.push(`${engine.marketTime} · GITHUB ${res}`);
    }
  }

  await logCycle({
    marketTime: engine.marketTime,
    scanned: engine.states.size,
    momentumHits: candidates.length,
    signalsCreated: created,
    breadth: last.breadth,
    note: created > 0 ? `${created} signal(s) from ${candidates.length} momentum hit(s)` : `${candidates.length} momentum hit(s), none above score ${minScore}`,
  });

  const cyclesLog = await listCycles(14);
  const snapshot: ScanSnapshot = {
    marketTime: engine.marketTime,
    sessionDay: engine.sessionDay,
    cycle: engine.cycle,
    universeSize: engine.states.size,
    breadth: last.breadth,
    advancing: last.advancing,
    declining: last.declining,
    vix: last.vix,
    indices: engine.indexQuotes(),
    movers: topMovers(engine.quotes(), 20),
    radar: candidates.slice(0, 14).map((c) => c.quote),
    newSignalIds: newIds,
    cycles: cyclesLog,
    actions: [...actions, ...last.tape.slice(0, 6)].slice(0, 24),
  };

  return { snapshot, actions };
}

function topMovers(quotes: Quote[], limit: number): Quote[] {
  return quotes
    .filter((q) => q.type === "EQUITY")
    .sort((a, b) => Math.abs(b.change5) * b.volumeRatio - Math.abs(a.change5) * a.volumeRatio)
    .slice(0, limit);
}



/** Evaluate resolved signals and tune the adaptive factor weights. */
export async function runLearning(
  batch?: { factors: Record<string, number>; outcome: "WIN" | "LOSS" | "SCRATCH"; score: number }[],
  auto = false,
): Promise<string> {
  const samples = batch && batch.length > 0 ? batch : await resolvedSamples(200);
  const rows = await loadWeights();
  const { rows: next, note } = adaptWeights(rows, samples, 0.42);
  await saveWeights(next);
  const winRate = samples.length ? (samples.filter((x) => x.outcome === "WIN").length / samples.length) * 100 : 0;
  const avgScore = samples.length ? samples.reduce((a, b) => a + b.score, 0) / samples.length : 0;
  const sorted = [...next].sort((a, b) => b.edge - a.edge);
  const labelOf = (key: string) => FACTOR_DEFS.find((f) => f.key === key)?.label ?? key;
  await addLearningRun({
    evaluated: samples.length,
    winRate: round(winRate, 1),
    avgScore: round(avgScore, 2),
    bestFactor: labelOf(sorted[0]?.factor ?? "momentum"),
    worstFactor: labelOf(sorted[sorted.length - 1]?.factor ?? "liquidity"),
    weights: weightsAsMap(next),
    note: `${auto ? "[auto] " : "[manual] "}${note}`,
  });
  return note;
}

/** Build signals_log.csv and commit it to the configured GitHub repository. */
export async function syncToGithub(manual = true): Promise<string> {
  const s = await getSettings();
  const cfg = githubConfigFrom(s);
  if (!cfg) return manual ? "GitHub not configured — add a fine-grained token and owner/repo in Settings." : "github skipped (not configured)";
  const rows = await allSignalsForCsv(4000);
  if (rows.length === 0) return manual ? "No signals to persist yet." : "github skipped (no rows)";
  const weights = weightsAsMap(await loadWeights());
  const localCsv = buildCsv(rows, weights);
  try {
    const remote = await ghReadCsv(cfg);
    const merged = mergeCsv(remote.content, rows, weights);
    const wins = rows.filter((r) => r.outcome === "WIN").length;
    const decided = rows.filter((r) => r.outcome).length;
    const message = `chore(aqme): sync signals_log.csv · ${merged.total} rows · +${merged.added} new · win rate ${
      decided ? ((wins / decided) * 100).toFixed(1) : "0.0"
    }%`;
    const res = await ghCommitCsv(cfg, merged.csv, message, remote.sha);
    if (!res.ok) return manual ? `GitHub commit failed: ${res.error}` : `github commit failed: ${res.error}`;
    await markGithub(rows.map((r) => r.id), res.sha ?? "");
    return manual
      ? `Committed ${merged.total} rows to ${cfg.owner}/${cfg.repo}/${cfg.path} (${res.sha?.slice(0, 7)}).`
      : `committed ${merged.total} rows (${res.sha?.slice(0, 7)})`;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown error";
    return manual ? `GitHub sync error: ${msg}` : `github error: ${msg}`;
  }
}

export async function localCsv(weights?: Record<string, number>): Promise<string> {
  const rows = await allSignalsForCsv(4000);
  return buildCsv(rows, weights);
}
