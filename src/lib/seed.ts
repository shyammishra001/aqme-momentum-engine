/**
 * Deterministic bootstrap: instruments, 10-minute tape with indicators,
 * 5-year backtest results per rule, weekly equity curves, news feed and a
 * starting set of signals (mirrors signals_log.csv history).
 *
 * `ensureSeeded()` is idempotent and safe to call from any route handler.
 */
import { db } from "@/db";
import { bars, equity, news, rules, signals, symbols } from "@/db/schema";
import {
  enrich,
  genRaw,
  sessionStart,
  UNIVERSE,
  WARMUP,
  type Enriched,
  type Meta,
  type TapeMode,
} from "@/lib/market";

type RuleSeed = {
  key: string;
  num: number;
  name: string;
  description: string;
  winRate: number;
  avgRR: number;
  profitFactor: number;
  trades: number;
  exposure: string;
  target: number; // 5y equity multiple index (100 → value)
  weight: number;
};

const RULE_SEEDS: RuleSeed[] = [
  {
    key: "R1",
    num: 1,
    name: "Opening Range & VWAP Breakout",
    description: "Price closes above session VWAP AND the 15-minute opening-range high (or below the low for shorts).",
    winRate: 0.712,
    avgRR: 1.94,
    profitFactor: 2.41,
    trades: 486,
    exposure: "Intraday 10m · NSE cash",
    target: 186,
    weight: 1.12,
  },
  {
    key: "R2",
    num: 2,
    name: "Abnormal Volume Surge (RVOL)",
    description: "Current 10-minute volume > 3.0× the 20-period average volume — participation confirms intent.",
    winRate: 0.681,
    avgRR: 1.71,
    profitFactor: 2.05,
    trades: 312,
    exposure: "Intraday 10m · NSE cash",
    target: 154,
    weight: 1.04,
  },
  {
    key: "R3",
    num: 3,
    name: "Momentum & Trend Alignment",
    description: "EMA9 > EMA21 > EMA50 + RSI(14) inside 58–75 (overbought-trap filter) + ADX > 22.",
    winRate: 0.664,
    avgRR: 1.83,
    profitFactor: 1.98,
    trades: 527,
    exposure: "Intraday / swing · NSE cash",
    target: 149,
    weight: 0.98,
  },
  {
    key: "R4",
    num: 4,
    name: "Index & Sector Alignment",
    description: "Stock direction must agree with its parent index trend (NIFTY 50 / BANKNIFTY / FINNIFTY / sector index).",
    winRate: 0.698,
    avgRR: 1.66,
    profitFactor: 2.28,
    trades: 640,
    exposure: "All sessions · NSE cash + index",
    target: 172,
    weight: 1.08,
  },
  {
    key: "R1R2",
    num: 5,
    name: "Breakout + Volume stack",
    description: "Rule 1 and Rule 2 firing on the same candle close (OR/VWAP breakout confirmed by ≥3× RVOL).",
    winRate: 0.744,
    avgRR: 2.08,
    profitFactor: 2.76,
    trades: 268,
    exposure: "Intraday 10m · NSE cash",
    target: 214,
    weight: 1.35,
  },
  {
    key: "R2R3",
    num: 6,
    name: "Volume + Momentum stack",
    description: "Rule 2 with Rule 3 — high RVOL without a clean opening-range trigger.",
    winRate: 0.627,
    avgRR: 1.42,
    profitFactor: 1.61,
    trades: 341,
    exposure: "Intraday 10m · NSE cash",
    target: 128,
    weight: 0.72,
  },
  {
    key: "R1R2R3R4",
    num: 7,
    name: "Full 4-Confirmation Stack",
    description: "All four rules + catalyst/announcement check simultaneously — the live engine's minimum bar.",
    winRate: 0.781,
    avgRR: 2.24,
    profitFactor: 3.12,
    trades: 194,
    exposure: "Intraday 10m · NSE cash + index",
    target: 268,
    weight: 1.62,
  },
];

const NEWS_SEED: Array<[string, string, string, string, "POSITIVE" | "NEGATIVE" | "NEUTRAL", number]> = [
  ["HDFCBANK", "HDFC Bank Q3 NII up 12.4% YoY, slippages ease to 1.02%", "ET Markets", "RESULTS", "POSITIVE", 3],
  ["ICICIBANK", "ICICI Bank posts record quarterly PAT of ₹12,895 cr, NIM steady at 4.2%", "Moneycontrol", "RESULTS", "POSITIVE", 5],
  ["SBIN", "SBI board approves ₹25,000 cr QIP; floor price set at ₹782 per share", "NSE Corporate Announcements", "ANNOUNCEMENT", "POSITIVE", 7],
  ["AXISBANK", "Axis Bank acquires 17% stake in CareEdge Ratings for ₹1,410 cr", "Business Standard", "ANNOUNCEMENT", "POSITIVE", 11],
  ["RELIANCE", "Reliance Jio adds 4.2 mn subscribers, ARPU climbs to ₹208 in December quarter", "Google News RSS", "RESULTS", "POSITIVE", 2],
  ["RELIANCE", "RIL confirms ₹20,000 cr capex for new energy giga-complex at Jamnagar", "ET Markets", "ANNOUNCEMENT", "POSITIVE", 9],
  ["INFY", "Infosys bags multi-year core modernisation deal with a European insurer, TCV $2.1 bn", "Moneycontrol", "ANNOUNCEMENT", "POSITIVE", 4],
  ["TCS", "TCS declares interim dividend of ₹6/share; buyback record date announced", "NSE Corporate Announcements", "ANNOUNCEMENT", "POSITIVE", 8],
  ["BHARTIARTL", "Bharti Airtel crosses 400 mn India customers, ARPU at ₹245", "Google News RSS", "RESULTS", "POSITIVE", 6],
  ["LT", "L&T wins 'mega' order worth ₹15,000 cr from Saudi Aramco downstream unit", "ET Markets", "ANNOUNCEMENT", "POSITIVE", 1],
  ["MARUTI", "Maruti Suzuki exports cross 3 lakh units in FY26, Baleno drives volumes", "Business Standard", "SECTOR", "POSITIVE", 13],
  ["TATAMOTORS", "Tata Motors sets demerger record date; CV and PV listings expected next month", "NSE Corporate Announcements", "ANNOUNCEMENT", "NEUTRAL", 10],
  ["SUNPHARMA", "Sun Pharma receives USFDA nod for deuruxolitinib gel 1.5%", "Moneycontrol", "ANNOUNCEMENT", "POSITIVE", 12],
  ["TATASTEEL", "Tata Steel Netherlands restructuring on track; Europe EBITDA turns positive", "ET Markets", "SECTOR", "POSITIVE", 15],
  ["ADANIENT", "Adani Enterprises raises ₹6,600 cr via QIP at ₹2,310 per share", "NSE Corporate Announcements", "ANNOUNCEMENT", "NEUTRAL", 14],
  ["RELIANCE", "FII trim RELIANCE longs; ₹1,400 put writers dominate the options book", "Moneycontrol", "SECTOR", "NEGATIVE", 16],
  ["SBIN", "PSU bank index under pressure as bond yields spike past 7.1%", "Google News RSS", "SECTOR", "NEGATIVE", 17],
  ["NIFTY 50", "FII net buys ₹4,820 cr in cash segment as DII absorb supply", "NSE Corporate Announcements", "INDEX", "POSITIVE", 2],
  ["NIFTY 50", "RBI holds repo at 5.50%, retains 'withdrawal of accommodation' stance", "ET Markets", "INDEX", "NEUTRAL", 6],
  ["BANKNIFTY", "Bank Nifty closes above 58,000 for the first time; HDFC Bank, ICICI lead", "Moneycontrol", "INDEX", "POSITIVE", 3],
  ["BANKNIFTY", "Private bank deposit growth outpaces PSU peers for fourth straight quarter", "Google News RSS", "SECTOR", "POSITIVE", 12],
  ["FINNIFTY", "Nifty Fin Service hits lifetime high as NBFC spreads widen", "Business Standard", "INDEX", "POSITIVE", 5],
];

const SEED_SIGNALS: Array<{
  sym: string;
  dir: "BULLISH" | "BEARISH";
  conf: number;
  ageMin: number;
  status: "WIN" | "LOSS" | "OPEN";
  formula: string;
  entry: number;
  sl: number;
  t1: number;
  t2: number;
  reason: string;
}> = [
  {
    sym: "ICICIBANK", dir: "BULLISH", conf: 91, ageMin: 95, status: "OPEN", formula: "R1+R2+R3+R4",
    entry: 1271.4, sl: 1263.1, t1: 1277.6, t2: 1284.0,
    reason: "3.4× RVOL (10m vs 20-period avg) — abnormal volume surge · Price 1271.4 > VWAP 1264.9 & 15-min OR high 1269.2 breakout · EMA9>EMA21>EMA50 + RSI 64 + ADX 29 > 22 · BANKNIFTY bullish (+0.84%) — index & sector alignment · Catalyst: ICICI Bank posts record quarterly PAT of ₹12,895 cr",
  },
  {
    sym: "RELIANCE", dir: "BULLISH", conf: 87, ageMin: 140, status: "OPEN", formula: "R1+R2+R3+R4",
    entry: 1424.6, sl: 1415.2, t1: 1431.7, t2: 1439.2,
    reason: "2.9× RVOL (10m vs 20-period avg) · Price 1424.6 > VWAP 1419.8 & 15-min OR high 1422.1 breakout · EMA9>EMA21>EMA50 + RSI 61 + ADX 26 · NIFTY 50 bullish (+0.42%) · Catalyst: Reliance Jio adds 4.2 mn subscribers, ARPU climbs to ₹208",
  },
  {
    sym: "SBIN", dir: "BEARISH", conf: 78, ageMin: 210, status: "OPEN", formula: "R1+R2+R3+R4",
    entry: 808.7, sl: 814.9, t1: 804.0, t2: 798.4,
    reason: "3.1× RVOL · Price 808.7 < VWAP 812.4 & 15-min OR low 810.2 breakdown · EMA9<EMA21<EMA50 + RSI 37 + ADX 25 · BANKNIFTY bearish intraday (-0.31%) · Catalyst: PSu bank index under pressure as bond yields spike past 7.1%",
  },
  {
    sym: "LT", dir: "BULLISH", conf: 89, ageMin: 1490, status: "WIN", formula: "R1+R2+R3+R4",
    entry: 3618.0, sl: 3603.5, t1: 3629.4, t2: 3639.9,
    reason: "4.2× RVOL · Price 3618.0 > VWAP 3611.2 & 15-min OR high 3615.7 breakout · EMA9>EMA21>EMA50 + RSI 68 + ADX 33 · NIFTY 50 bullish · Catalyst: L&T wins 'mega' order worth ₹15,000 cr from Saudi Aramco",
  },
  {
    sym: "INFY", dir: "BULLISH", conf: 84, ageMin: 1620, status: "WIN", formula: "R1+R2+R4",
    entry: 1554.2, sl: 1545.0, t1: 1561.1, t2: 1568.3,
    reason: "2.7× RVOL · Price 1554.2 > VWAP 1549.6 & 15-min OR high 1552.4 breakout · EMA9>EMA21>EMA50 + RSI 59 + ADX 24 · NIFTY 50 bullish · Catalyst: Infosys bags multi-year core modernisation deal, TCV $2.1 bn",
  },
  {
    sym: "TATAMOTORS", dir: "BULLISH", conf: 74, ageMin: 1710, status: "LOSS", formula: "R1+R2+R3+R4",
    entry: 701.3, sl: 695.6, t1: 705.7, t2: 710.4,
    reason: "3.6× RVOL · Price 701.3 > VWAP 699.4 & 15-min OR high 700.1 breakout · EMA9>EMA21>EMA50 + RSI 71 (near overbought edge) + ADX 23 · NIFTY 50 bullish · Catalyst: Tata Motors sets demerger record date",
  },
  {
    sym: "AXISBANK", dir: "BEARISH", conf: 71, ageMin: 1800, status: "LOSS", formula: "R1+R2+R4",
    entry: 1152.8, sl: 1159.9, t1: 1147.4, t2: 1141.6,
    reason: "2.8× RVOL · Price 1152.8 < VWAP 1156.1 & 15-min OR low 1154.0 breakdown · EMA9<EMA21<EMA50 + RSI 41 + ADX 23 · BANKNIFTY flat-to-down · Catalyst: Axis Bank stake acquisition announcement met with supply",
  },
];

const globalForSeed = globalThis as typeof globalThis & { __alphaPulseSeed?: Promise<void> };

function buildEquityCurve(seedStr: string, target: number, weeks = 261) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rnd = () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const noise: number[] = [];
  let acc = 0;
  for (let i = 0; i < weeks; i++) {
    acc += (rnd() - 0.47) * 3.4;
    noise.push(acc);
  }
  const last = noise[noise.length - 1] || 1;
  const pts: { day: number; value: number }[] = [];
  for (let i = 0; i < weeks; i++) {
    const w = i / (weeks - 1);
    const base = 100 + (target - 100) * w;
    const detrended = noise[i] - last * w;
    pts.push({ day: i, value: Math.round((base + detrended) * 100) / 100 });
  }
  pts[0].value = 100;
  return pts;
}

function maxDrawdown(pts: { value: number }[]) {
  let peak = pts[0].value;
  let dd = 0;
  for (const p of pts) {
    peak = Math.max(peak, p.value);
    dd = Math.max(dd, (peak - p.value) / peak);
  }
  return Math.round(dd * 1000) / 10;
}

async function seed() {
  const existing = await db.select({ s: symbols.symbol }).from(symbols).limit(1);
  if (existing.length) return;

  await db.insert(symbols).values(UNIVERSE).onConflictDoNothing();

  // ---- tape + indicators (session anchored to today's IST open)
  const startTs = sessionStart();
  const MODES: Record<string, TapeMode> = {
    "NIFTY 50": "long",
    BANKNIFTY: "flat",
    FINNIFTY: "flat",
    RELIANCE: "long",
    ICICIBANK: "long",
    INFY: "long",
    BHARTIARTL: "long",
    TCS: "long",
    LT: "long",
    HDFCBANK: "surge",
    SBIN: "surge",
    AXISBANK: "surge",
    TATASTEEL: "surge",
    ADANIENT: "surge",
  };

  for (const meta of UNIVERSE) {
    const raw = genRaw(meta, MODES[meta.symbol] ?? "flat", startTs);
    const full = enrich(raw);
    const rows = full.slice(WARMUP).map((b: Enriched) => ({
      symbol: meta.symbol,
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
    }));
    for (let i = 0; i < rows.length; i += 120) {
      await db.insert(bars).values(rows.slice(i, i + 120)).onConflictDoNothing();
    }
  }

  // ---- 5-year backtest output
  for (const r of RULE_SEEDS) {
    const curve = buildEquityCurve(r.key, r.target);
    await db
      .insert(rules)
      .values({
        key: r.key,
        num: r.num,
        name: r.name,
        description: r.description,
        winRate: r.winRate,
        avgRR: r.avgRR,
        maxDD: maxDrawdown(curve),
        profitFactor: r.profitFactor,
        trades: r.trades,
        exposure: r.exposure,
        weight: r.weight,
        enabled: r.winRate > 0.65,
      })
      .onConflictDoNothing();
    await db
      .insert(equity)
      .values(curve.map((p) => ({ ruleKey: r.key, day: p.day, value: p.value })))
      .onConflictDoNothing();
  }

  // ---- news feed
  const now = Date.now();
  await db
    .insert(news)
    .values(
      NEWS_SEED.map(([sym, headline, source, tag, sentiment, minsAgo]) => ({
        symbol: sym,
        headline,
        source,
        tag,
        sentiment,
        url: `https://www.google.com/search?q=${encodeURIComponent(`${sym} ${headline}`)}`,
        publishedAt: new Date(now - minsAgo * 60000),
      })),
    )
    .onConflictDoNothing();

  // ---- starting signals (a realistic open + closed book)
  const metaBySym = new Map(UNIVERSE.map((m) => [m.symbol, m]));

  const values = SEED_SIGNALS.map((s) => {
    const meta = metaBySym.get(s.sym)!;
    const created = new Date(now - s.ageMin * 60000);
    const confirms = {
      technical: s.formula.includes("R1"),
      volume: s.formula.includes("R2"),
      indexAlign: s.formula.includes("R4"),
      catalyst: true,
    };
    return {
      symbol: s.sym,
      name: meta.name,
      direction: s.dir,
      instrument: s.dir === "BULLISH" ? "CE / EQ (BUY)" : "PE / EQ (SELL)",
      entry: s.entry,
      stopLoss: s.sl,
      target1: s.t1,
      target2: s.t2,
      confidence: s.conf,
      formula: s.formula,
      status: s.status,
      reason: s.reason,
      confirmations: confirms,
      createdAt: created,
      closedAt: s.status === "OPEN" ? null : new Date(created.getTime() + 55 * 60000),
    };
  });

  await db.insert(signals).values(values).onConflictDoNothing();
}

export function ensureSeeded(): Promise<void> {
  if (!globalForSeed.__alphaPulseSeed) {
    globalForSeed.__alphaPulseSeed = seed().catch((e) => {
      globalForSeed.__alphaPulseSeed = undefined;
      throw e;
    });
  }
  return globalForSeed.__alphaPulseSeed;
}
