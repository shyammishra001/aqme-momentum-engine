/**
 * AlphaPulse India — market core.
 * Deterministic synthetic NSE tape generator + the indicator / rule math used
 * by both the 5-year backtester and the live multi-confirmation scanner.
 * Everything here is pure (no I/O) so it can be unit-reasoned about and reused.
 */

export type Meta = {
  symbol: string;
  name: string;
  kind: "STOCK" | "INDEX";
  parent: string;
  sector: string;
  base: number;
  lot: number;
};

export const NIFTY = "NIFTY 50";
export const BANKNIFTY = "BANKNIFTY";
export const FINNIFTY = "FINNIFTY";

export const UNIVERSE: Meta[] = [
  { symbol: "NIFTY 50", name: "Nifty 50 Index", kind: "INDEX", parent: "—", sector: "Index", base: 26140, lot: 25 },
  { symbol: "BANKNIFTY", name: "Nifty Bank Index", kind: "INDEX", parent: "—", sector: "Index", base: 58420, lot: 15 },
  { symbol: "FINNIFTY", name: "Nifty Fin Service", kind: "INDEX", parent: "—", sector: "Index", base: 27310, lot: 25 },
  { symbol: "RELIANCE", name: "Reliance Industries", kind: "STOCK", parent: NIFTY, sector: "Oil to Telecom", base: 1418, lot: 250 },
  { symbol: "HDFCBANK", name: "HDFC Bank", kind: "STOCK", parent: BANKNIFTY, sector: "Private Bank", base: 1694, lot: 550 },
  { symbol: "ICICIBANK", name: "ICICI Bank", kind: "STOCK", parent: BANKNIFTY, sector: "Private Bank", base: 1268, lot: 700 },
  { symbol: "SBIN", name: "State Bank of India", kind: "STOCK", parent: BANKNIFTY, sector: "PSU Bank", base: 812, lot: 750 },
  { symbol: "AXISBANK", name: "Axis Bank", kind: "STOCK", parent: BANKNIFTY, sector: "Private Bank", base: 1147, lot: 625 },
  { symbol: "INFY", name: "Infosys", kind: "STOCK", parent: NIFTY, sector: "IT Services", base: 1562, lot: 400 },
  { symbol: "TCS", name: "Tata Consultancy", kind: "STOCK", parent: NIFTY, sector: "IT Services", base: 3128, lot: 175 },
  { symbol: "BHARTIARTL", name: "Bharti Airtel", kind: "STOCK", parent: NIFTY, sector: "Telecom", base: 1976, lot: 450 },
  { symbol: "LT", name: "Larsen & Toubro", kind: "STOCK", parent: NIFTY, sector: "Capital Goods", base: 3642, lot: 150 },
  { symbol: "MARUTI", name: "Maruti Suzuki", kind: "STOCK", parent: NIFTY, sector: "Auto", base: 12480, lot: 50 },
  { symbol: "TATAMOTORS", name: "Tata Motors", kind: "STOCK", parent: NIFTY, sector: "Auto", base: 694, lot: 800 },
  { symbol: "SUNPHARMA", name: "Sun Pharmaceutical", kind: "STOCK", parent: NIFTY, sector: "Pharma", base: 1684, lot: 250 },
  { symbol: "TATASTEEL", name: "Tata Steel", kind: "STOCK", parent: NIFTY, sector: "Metals", base: 142, lot: 5500 },
  { symbol: "ADANIENT", name: "Adani Enterprises", kind: "STOCK", parent: NIFTY, sector: "Conglomerate", base: 2448, lot: 300 },
];

export const STOCKS = UNIVERSE.filter((s) => s.kind === "STOCK");
export const INDICES = UNIVERSE.filter((s) => s.kind === "INDEX");

/* ------------------------------------------------------------------ random */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ------------------------------------------------------------------- tape */

export const BARS_PER_DAY = 36; // 10-minute candles, 09:15 → 15:25 IST
export const DAYS = 10;
export const WARMUP = 108; // 3 full sessions of warm-up (keeps bars day-aligned)
/** 02 Feb 2026, 09:15 IST expressed in epoch minutes */
export const START_TS = Math.floor(Date.UTC(2026, 1, 2, 3, 45) / 60000);

export type RawBar = {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

/**
 * Session shape for the final stretch of the last day:
 *  - "long"  : sustained half-day rally (breakout candidates)
 *  - "short" : sustained half-day decline
 *  - "surge" : normal drift but a concentrated 2-candle volume burst
 *  - "flat"  : ordinary regime
 */
export type TapeMode = "long" | "short" | "surge" | "flat";

/** Generate a realistic intraday tape with regime shifts and volume spikes. */
export function genRaw(meta: Meta, mode: TapeMode = "flat", startTs: number = START_TS): RawBar[] {
  const rnd = mulberry32(hashSeed(meta.symbol) ^ 0x9e3779b9);
  const total = WARMUP + BARS_PER_DAY * DAYS;
  const lastDayIdx = Math.floor((total - 1) / BARS_PER_DAY);
  const out: RawBar[] = [];
  let price = meta.base * (0.985 + rnd() * 0.03);
  const sigma = meta.kind === "INDEX" ? 0.0011 : 0.0021;
  const baseVol = meta.kind === "INDEX" ? 1_850_000 : 340_000;

  for (let i = 0; i < total; i++) {
    const day = Math.floor(i / BARS_PER_DAY);
    const inDay = i % BARS_PER_DAY;
    const isLastDay = day === lastDayIdx;
    const stretchBars = mode === "long" || mode === "short" ? 16 : 8;
    const isFinalStretch = isLastDay && inDay >= BARS_PER_DAY - stretchBars;
    const isSurge = isLastDay && inDay >= BARS_PER_DAY - 2 && mode !== "flat";

    if (inDay === 0) {
      // overnight gap + fresh day regime
      price *= 1 + (rnd() - 0.47) * sigma * 6;
    }

    let drift = (rnd() - 0.5) * sigma * 2;
    // multi-hour trend regime
    drift += Math.sin((i + (hashSeed(meta.symbol) % 40)) / 26) * sigma * 0.45;
    if (isFinalStretch && mode === "long") drift += sigma * 1.15;
    if (isFinalStretch && mode === "short") drift -= sigma * 1.15;
    if (isFinalStretch && (mode === "flat" || mode === "surge")) drift -= sigma * 0.35;

    const open = price;
    const close = open * (1 + drift);
    const wick = open * sigma * (0.5 + rnd() * 1.6);
    const high = Math.max(open, close) + wick * rnd();
    const low = Math.min(open, close) - wick * rnd();

    const dayShape = 0.55 + 1.15 * Math.sin((Math.PI * (inDay + 1)) / BARS_PER_DAY);
    let vol = baseVol * dayShape * (0.65 + rnd() * 0.75);
    if (rnd() < 0.07) vol *= 2.2 + rnd() * 2.6; // abnormal surge
    if (isSurge) vol *= 5 + rnd() * 2.4; // concentrated 20-period RVOL spike

    out.push({
      ts: startTs + day * 1440 + inDay * 10,
      open: r2(open),
      high: r2(high),
      low: r2(low),
      close: r2(close),
      volume: Math.round(vol),
    });
    price = close;
  }
  return out;
}

/** Epoch-minutes of 09:15 IST on the current trading day. */
export function istSessionOpen(): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? "1");
  return Math.floor(Date.UTC(g("year"), g("month") - 1, g("day"), 3, 45) / 60000);
}

/**
 * Epoch-minutes for the first bar of the generated tape, positioned so the
 * final candle lands on today's 15:25 IST close.
 */
export function sessionStart(): number {
  const totalBars = WARMUP + BARS_PER_DAY * DAYS;
  const totalDays = Math.ceil(totalBars / BARS_PER_DAY);
  return istSessionOpen() - (totalDays - 1) * 1440;
}

export function r2(n: number) {
  return Math.round(n * 100) / 100;
}

/* -------------------------------------------------------------- indicators */

export function emaArr(vals: number[], n: number) {
  const k = 2 / (n + 1);
  const out: number[] = [];
  let prev = vals[0];
  for (let i = 0; i < vals.length; i++) {
    prev = i === 0 ? vals[0] : vals[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

export function rsiArr(closes: number[], n = 14) {
  const out: number[] = new Array(closes.length).fill(50);
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    const g = Math.max(d, 0);
    const l = Math.max(-d, 0);
    if (i <= n) {
      gain = (gain * (i - 1) + g) / i;
      loss = (loss * (i - 1) + l) / i;
    } else {
      gain = (gain * (n - 1) + g) / n;
      loss = (loss * (n - 1) + l) / n;
    }
    const rs = loss === 0 ? 100 : gain / loss;
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + rs);
  }
  return out;
}

export function atrArr(bars: RawBar[], n = 14) {
  const out: number[] = [];
  let prev = (bars[0].high - bars[0].low) || bars[0].close * 0.01;
  for (let i = 0; i < bars.length; i++) {
    const pc = i === 0 ? bars[i].open : bars[i - 1].close;
    const tr = Math.max(bars[i].high - bars[i].low, Math.abs(bars[i].high - pc), Math.abs(bars[i].low - pc));
    prev = (prev * (n - 1) + tr) / n;
    out.push(prev);
  }
  return out;
}

export function adxArr(bars: RawBar[], n = 14) {
  const pdm: number[] = [0];
  const ndm: number[] = [0];
  for (let i = 1; i < bars.length; i++) {
    const up = bars[i].high - bars[i - 1].high;
    const dn = bars[i - 1].low - bars[i].low;
    pdm.push(up > dn && up > 0 ? up : 0);
    ndm.push(dn > up && dn > 0 ? dn : 0);
  }
  const tr = atrArr(bars, n);
  const smooth = (arr: number[]) => {
    const out: number[] = [];
    let s = 0;
    for (let i = 0; i < arr.length; i++) {
      s = i < n ? s + arr[i] : s - s / n + arr[i];
      out.push(s);
    }
    return out;
  };
  const str = smooth(tr);
  const spdm = smooth(pdm);
  const sndm = smooth(ndm);
  const dx: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    const pdi = str[i] ? (100 * spdm[i]) / str[i] : 0;
    const ndi = str[i] ? (100 * sndm[i]) / str[i] : 0;
    const sum = pdi + ndi;
    dx.push(sum ? (100 * Math.abs(pdi - ndi)) / sum : 0);
  }
  const out: number[] = [];
  let prev = dx[0];
  for (let i = 0; i < dx.length; i++) {
    prev = i < n ? dx[i] : (prev * (n - 1) + dx[i]) / n;
    out.push(prev);
  }
  return out;
}

export function vwapArr(bars: RawBar[]) {
  const out: number[] = [];
  let pv = 0;
  let vol = 0;
  for (let i = 0; i < bars.length; i++) {
    if (i % BARS_PER_DAY === 0) {
      pv = 0;
      vol = 0;
    }
    const tp = (bars[i].high + bars[i].low + bars[i].close) / 3;
    pv += tp * bars[i].volume;
    vol += bars[i].volume;
    out.push(vol ? pv / vol : bars[i].close);
  }
  return out;
}

export function rvolArr(bars: RawBar[], n = 20) {
  return bars.map((_, i) => {
    if (i < n + 1) return 1;
    let s = 0;
    for (let k = i - n; k < i; k++) s += bars[k].volume;
    const avg = s / n;
    return avg ? bars[i].volume / avg : 1;
  });
}

/** 15-minute opening range (first two 10-minute candles of the session). */
export function orArr(bars: RawBar[]) {
  const highs: number[] = [];
  const lows: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    const inDay = i % BARS_PER_DAY;
    if (inDay === 0) {
      highs[i] = bars[i].high;
      lows[i] = bars[i].low;
    } else if (inDay <= 2) {
      highs[i] = Math.max(highs[i - 1], bars[i].high);
      lows[i] = Math.min(lows[i - 1], bars[i].low);
    } else {
      highs[i] = highs[i - 1];
      lows[i] = lows[i - 1];
    }
  }
  return { highs, lows };
}

export type Enriched = RawBar & {
  vwap: number;
  ema9: number;
  ema21: number;
  ema50: number;
  rsi: number;
  adx: number;
  atr: number;
  rvol: number;
  orHigh: number;
  orLow: number;
};

export function enrich(raw: RawBar[]): Enriched[] {
  const closes = raw.map((b) => b.close);
  const e9 = emaArr(closes, 9);
  const e21 = emaArr(closes, 21);
  const e50 = emaArr(closes, 50);
  const rsi = rsiArr(closes, 14);
  const adx = adxArr(raw, 14);
  const atr = atrArr(raw, 14);
  const vwap = vwapArr(raw);
  const rvol = rvolArr(raw, 20);
  const { highs, lows } = orArr(raw);
  return raw.map((b, i) => ({
    ...b,
    vwap: r2(vwap[i]),
    ema9: r2(e9[i]),
    ema21: r2(e21[i]),
    ema50: r2(e50[i]),
    rsi: Math.round(rsi[i] * 10) / 10,
    adx: Math.round(adx[i] * 10) / 10,
    atr: r2(atr[i]),
    rvol: Math.round(rvol[i] * 100) / 100,
    orHigh: r2(highs[i]),
    orLow: r2(lows[i]),
  }));
}

/* ------------------------------------------------------------- rule engine */

export type Confirms = {
  technical: boolean;
  volume: boolean;
  indexAlign: boolean;
  catalyst: boolean;
};

export type RuleDetail = {
  r1: boolean; // OR / VWAP breakout
  r2: boolean; // RVOL surge
  r3: boolean; // momentum & trend alignment
  r4: boolean; // index & sector alignment
};

export function ruleDetail(
  bar: Enriched,
  prev: Enriched,
  indexBar: Enriched | undefined,
  dir: "BULLISH" | "BEARISH",
): RuleDetail {
  const bull = dir === "BULLISH";
  const r1 = bull
    ? bar.close > bar.vwap && bar.close > bar.orHigh
    : bar.close < bar.vwap && bar.close < bar.orLow;
  const r2 = bar.rvol >= 2.5;
  const stack = bar.ema9 > bar.ema21 && bar.ema21 > bar.ema50;
  const invStack = bar.ema9 < bar.ema21 && bar.ema21 < bar.ema50;
  const rsiOk = bar.rsi >= 58 && bar.rsi <= 75;
  const rsiBearOk = bar.rsi <= 42 && bar.rsi >= 25;
  const r3 = bull ? stack && rsiOk && bar.adx > 22 : invStack && rsiBearOk && bar.adx > 22;
  const idxBull = indexBar ? indexBar.close > indexBar.ema21 && indexBar.ema9 > indexBar.ema50 : false;
  const r4 = bull ? idxBull : indexBar ? !idxBull : false;
  void prev;
  return { r1, r2, r3, r4 };
}

export function detectDirection(bar: Enriched): "BULLISH" | "BEARISH" {
  const up = bar.close > bar.vwap && bar.close > bar.orHigh;
  const down = bar.close < bar.vwap && bar.close < bar.orLow;
  if (up && bar.ema9 > bar.ema21) return "BULLISH";
  if (down && bar.ema9 < bar.ema21) return "BEARISH";
  return bar.ema9 >= bar.ema21 ? "BULLISH" : "BEARISH";
}

/* ------------------------------------------------------------------ format */

export const inr = (n: number) =>
  n.toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 });

export const compact = (n: number) =>
  n >= 1e7
    ? `${(n / 1e7).toFixed(2)}Cr`
    : n >= 1e5
      ? `${(n / 1e5).toFixed(2)}L`
      : n.toLocaleString("en-IN");

export function istTime(tsMin: number) {
  const d = new Date(tsMin * 60000);
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
    hour12: false,
  });
}

export function istDate(d: Date) {
  return d.toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Kolkata",
    hour12: false,
  });
}
