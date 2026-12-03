import {
  EQUITY_UNIVERSE,
  INDEX_UNIVERSE,
  INDICES,
  INSTRUMENT_MAP,
  UNIVERSE,
  type Instrument,
} from "@/lib/universe";
import { atrPct, clamp, ema, makeRng, normal, round, rsi as rsiOf } from "@/lib/indicators";
import type { Direction, Quote } from "@/lib/types";

export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface Shock {
  remaining: number;
  drift: number;
  volMult: number;
  catalyst: string;
  sectorWide: boolean;
}

export interface SymbolEvent {
  catalyst: string;
  minutesAgo: number;
  sectorWide: boolean;
  drift: number;
}

interface SymbolState {
  inst: Instrument;
  prevClose: number;
  open: number;
  price: number;
  high: number;
  low: number;
  bars: Bar[];
  cumVol: number;
  sumPV: number;
  sumV: number;
  rsi: number;
  vwap: number;
  ema20: number;
  atr: number;
  change5: number;
  change10: number;
  changeDay: number;
  volRatio: number;
  lastReturn: number;
  spark: number[];
  shock: Shock | null;
  /** post-event profit booking / short covering that retraces part of the impulse */
  retrace: { remaining: number; drift: number } | null;
  shockAccum: number;
  event: SymbolEvent | null;
  cooldownUntil: number;
}

export interface DetectConfig {
  move5Threshold: number;
  move10Threshold: number;
  volRatioThreshold: number;
}

export interface Candidate {
  quote: Quote;
  direction: Direction;
  atrPct: number;
  gapPct: number;
  sectorBreadth: number;
  event: SymbolEvent | null;
  minutesTraded: number;
  nearCircuit: boolean;
  lotSize: number;
  barVolume: number;
  avgBarVolume: number;
  dayVolume: number;
  ema20: number;
  dayHigh: number;
  dayLow: number;
  prevClose: number;
}

export interface CycleResult {
  marketTime: string;
  sessionDay: string;
  cycle: number;
  breadth: number;
  advancing: number;
  declining: number;
  vix: number;
  tape: string[];
}

const SESSION_MINUTES = 375; // 09:15 -> 15:30 IST
const OPEN_MINUTE = 9 * 60 + 15;

const LONG_CATALYSTS = [
  "RESULTS_BEAT",
  "ORDER_WIN",
  "BLOCK_DEAL_BUY",
  "INSTITUTIONAL_ACCUMULATION",
  "BROKER_UPGRADE",
  "GUIDANCE_RAISE",
  "SECTOR_POLICY_TAILWIND",
  "FII_ACCUMULATION",
  "CAPACITY_EXPANSION",
  "INDEX_INCLUSION",
];

const SHORT_CATALYSTS = [
  "RESULTS_MISS",
  "GUIDANCE_CUT",
  "BLOCK_DEAL_SELL",
  "BROKER_DOWNGRADE",
  "REGULATORY_ACTION",
  "FII_EXIT",
  "PLEDGE_INVOCATION",
  "SECTOR_POLICY_HEADWIND",
  "PROMOTER_SELLING",
  "PROVISION_WRITEOFF",
];

function timeLabel(minute: number): string {
  const total = OPEN_MINUTE + minute;
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function sessionLabel(dayIndex: number, now: Date): string {
  const d = new Date(now.getTime() + dayIndex * 86_400_000);
  return d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

export class MarketEngine {
  states = new Map<string, SymbolState>();
  rng: () => number;
  cycle = 0;
  minute = 0;
  dayIndex = 0;
  startedAt = Date.now();
  marketDrift = 0;
  vix = 13.4;
  breadth = 0.5;
  advancing = 0;
  declining = 0;
  tape: string[] = [];
  sectorBreadth: Record<string, { up: number; total: number }> = {};
  eventRate: number;
  volatilityScale: number;

  constructor(seed = Date.now() & 0x7fffffff, eventRate = 0.0095, volatilityScale = 1) {
    this.rng = makeRng(seed);
    this.eventRate = eventRate;
    this.volatilityScale = volatilityScale;
    for (const inst of UNIVERSE) {
      if (inst.symbol === "INDIAVIX") continue;
      const gap = normal(this.rng) * 0.004;
      const prevClose = round(inst.base * (1 - gap), 2);
      const open = round(prevClose * (1 + normal(this.rng) * 0.0018), 2);
      this.states.set(inst.symbol, {
        inst,
        prevClose,
        open,
        price: open,
        high: open,
        low: open,
        bars: [],
        cumVol: 0,
        sumPV: 0,
        sumV: 0,
        rsi: 50,
        vwap: open,
        ema20: open,
        atr: 0.4,
        change5: 0,
        change10: 0,
        changeDay: 0,
        volRatio: 1,
        lastReturn: 0,
        spark: [open],
        shock: null,
        retrace: null,
        shockAccum: 0,
        event: null,
        cooldownUntil: 0,
      });
    }
  }

  get sessionDay(): string {
    return sessionLabel(this.dayIndex, new Date(this.startedAt));
  }

  get marketTime(): string {
    return timeLabel(this.minute);
  }

  priceOf(symbol: string): number | null {
    return this.states.get(symbol)?.price ?? null;
  }

  setCooldown(symbol: string, minutes: number) {
    const s = this.states.get(symbol);
    if (s) s.cooldownUntil = this.cycle + minutes;
  }

  onCooldown(symbol: string): boolean {
    const s = this.states.get(symbol);
    return !!s && s.cooldownUntil > this.cycle;
  }

  private spawnShock(symbol: string, direction: Direction, sectorWide: boolean) {
    const s = this.states.get(symbol);
    if (!s || s.shock) return;
    const list = direction === "LONG" ? LONG_CATALYSTS : SHORT_CATALYSTS;
    const catalyst = list[Math.floor(this.rng() * list.length)];
    const magnitude = 0.0042 + this.rng() * 0.0078; // 0.42% .. 1.2% per minute
    const duration = 5 + Math.floor(this.rng() * 5); // 5 .. 9 minutes
    s.shock = {
      remaining: duration,
      drift: (direction === "LONG" ? 1 : -1) * magnitude * (0.65 + this.rng() * 0.6),
      volMult: 3 + this.rng() * 5.4,
      catalyst,
      sectorWide,
    };
    s.event = { catalyst, minutesAgo: 0, sectorWide, drift: s.shock.drift };
    this.tape.unshift(
      `${this.marketTime} · ${symbol} · ${catalyst.replace(/_/g, " ")} · ${round(s.shock.volMult, 1)}x volume`,
    );
    if (this.tape.length > 60) this.tape.pop();
  }

  private maybeSpawnEvents() {
    // sector-wide news cluster
    if (this.rng() < 0.05) {
      const sectors = Object.keys(this.sectorBreadth);
      if (sectors.length > 0) {
        const sector = sectors[Math.floor(this.rng() * sectors.length)];
        const members = EQUITY_UNIVERSE.filter((e) => e.sector === sector);
        const dir: Direction = this.rng() < 0.6 ? "LONG" : "SHORT";
        const picks = members.sort(() => this.rng() - 0.5).slice(0, 3 + Math.floor(this.rng() * 3));
        for (const m of picks) this.spawnShock(m.symbol, dir, true);
        this.tape.unshift(
          `${this.marketTime} · SECTOR TAPE · ${sector} group move (${picks.length} stocks, ${dir})`,
        );
      }
    }
    // index-level flow burst
    if (this.rng() < 0.03) {
      const idx = INDEX_UNIVERSE[Math.floor(this.rng() * INDEX_UNIVERSE.length)];
      this.spawnShock(idx.symbol, this.rng() < 0.58 ? "LONG" : "SHORT", true);
    }
    // idiosyncratic single-stock bursts
    for (const s of this.states.values()) {
      if (s.inst.type !== "EQUITY") continue;
      if (this.rng() < this.eventRate) {
        this.spawnShock(s.inst.symbol, this.rng() < 0.62 ? "LONG" : "SHORT", false);
      }
    }
  }

  private updateEquity(s: SymbolState) {
    const minute = this.minute;
    const sigma = 0.0011 * s.inst.beta * this.volatilityScale;
    // base drift + intraday mean reversion so day moves stay believable
    let ret = this.marketDrift * s.inst.beta * 0.55 + normal(this.rng) * sigma - 0.014 * (s.price / s.prevClose - 1);
    let volMult = 1;
    if (s.shock) {
      ret += s.shock.drift;
      s.shockAccum += s.shock.drift;
      volMult = s.shock.volMult;
      s.shock.remaining -= 1;
      if (s.shock.remaining <= 0) {
        // once the catalyst impulse ends, ~34% of it is given back over 12 minutes
        s.retrace = { remaining: 12, drift: (-s.shockAccum * 0.34) / 12 };
        s.shockAccum = 0;
        s.shock = null;
      }
    } else if (s.retrace) {
      ret += s.retrace.drift;
      volMult = 1.8;
      s.retrace.remaining -= 1;
      if (s.retrace.remaining <= 0) s.retrace = null;
    }
    if (s.event) {
      s.event.minutesAgo += 1;
      if (s.event.minutesAgo > 22) s.event = null;
    }

    const next = round(s.price * (1 + ret), 2);
    // circuit limit guard (10% band, 5% for micro caps)
    const band = s.inst.base < 60 ? 0.05 : 0.1;
    const capped = clamp(next, s.prevClose * (1 - band), s.prevClose * (1 + band));
    const o = s.price;
    s.price = capped;
    s.lastReturn = capped / o - 1;
    s.high = Math.max(s.high, capped);
    s.low = Math.min(s.low, capped);

    const uShape =
      1 + 1.7 * Math.exp(-minute / 22) + 1.25 * Math.exp(-(SESSION_MINUTES - minute) / 26);
    const vol =
      ((s.inst.adv / SESSION_MINUTES) *
        uShape *
        volMult *
        Math.exp(normal(this.rng) * 0.42) *
        (1 + Math.abs(s.lastReturn) * 55)) |
      0;

    s.bars.push({
      t: minute,
      o,
      h: Math.max(o, capped) * (1 + Math.abs(normal(this.rng)) * 0.0006),
      l: Math.min(o, capped) * (1 - Math.abs(normal(this.rng)) * 0.0006),
      c: capped,
      v: vol,
    });
    if (s.bars.length > 120) s.bars.shift();

    s.cumVol += vol;
    s.sumPV += vol * capped;
    s.sumV += vol;
    s.vwap = s.sumV > 0 ? s.sumPV / s.sumV : capped;

    const closes = s.bars.map((b) => b.c);
    s.rsi = rsiOf(closes.slice(-40), 14);
    s.atr = atrPct(s.bars.slice(-40), 14);
    s.ema20 = ema(closes.slice(-20), 20);
    s.change5 = closes.length >= 6 ? (capped / closes[closes.length - 6] - 1) * 100 : (capped / s.open - 1) * 100;
    s.change10 = closes.length >= 11 ? (capped / closes[closes.length - 11] - 1) * 100 : s.change5;
    s.changeDay = (capped / s.prevClose - 1) * 100;

    const window = s.bars.slice(-21, -1);
    const avgBarVol = window.length
      ? window.reduce((a, b) => a + b.v, 0) / window.length
      : s.inst.adv / SESSION_MINUTES;
    s.volRatio = avgBarVol > 0 ? vol / avgBarVol : 1;

    s.spark.push(capped);
    if (s.spark.length > 48) s.spark.shift();
  }

  private updateIndices() {
    for (const idx of INDICES) {
      if (idx.symbol === "INDIAVIX") continue;
      const s = this.states.get(idx.symbol);
      if (!s) continue;
      let memberRet = 0;
      let count = 0;
      for (const m of idx.members ?? []) {
        const ms = this.states.get(m);
        if (ms) {
          memberRet += ms.lastReturn;
          count += 1;
        }
      }
      const base = count > 0 ? memberRet / count : 0;
      // gentle mean reversion keeps index levels realistic over a long session
      let ret = base * 1.05 + normal(this.rng) * 0.0004 - 0.09 * (s.price / s.prevClose - 1);
      let volMult = 1;
      if (s.shock) {
        ret += s.shock.drift * 0.35;
        volMult = s.shock.volMult * 0.8;
        s.shock.remaining -= 1;
        if (s.shock.remaining <= 0) s.shock = null;
      }
      if (s.event) {
        s.event.minutesAgo += 1;
        if (s.event.minutesAgo > 22) s.event = null;
      }
      const next = clamp(round(s.price * (1 + ret), 2), s.prevClose * 0.98, s.prevClose * 1.02);
      const o = s.price;
      s.price = next;
      s.lastReturn = next / o - 1;
      s.high = Math.max(s.high, next);
      s.low = Math.min(s.low, next);
      const vol = ((s.inst.adv / SESSION_MINUTES) * volMult * (1 + Math.abs(ret) * 40)) | 0;
      s.bars.push({
        t: this.minute,
        o,
        h: Math.max(o, next),
        l: Math.min(o, next),
        c: next,
        v: vol,
      });
      if (s.bars.length > 120) s.bars.shift();
      s.cumVol += vol;
      s.sumPV += vol * next;
      s.sumV += vol;
      s.vwap = s.sumV > 0 ? s.sumPV / s.sumV : next;
      const closes = s.bars.map((b) => b.c);
      s.rsi = rsiOf(closes.slice(-40), 14);
      s.atr = atrPct(s.bars.slice(-40), 14);
      s.ema20 = ema(closes.slice(-20), 20);
      s.change5 = closes.length >= 6 ? (next / closes[closes.length - 6] - 1) * 100 : (next / s.open - 1) * 100;
      s.change10 = closes.length >= 11 ? (next / closes[closes.length - 11] - 1) * 100 : s.change5;
      s.changeDay = (next / s.prevClose) * 100 - 100;
      const window = s.bars.slice(-21, -1);
      const avgBarVol = window.length
        ? window.reduce((a, b) => a + b.v, 0) / window.length
        : s.inst.adv / SESSION_MINUTES;
      s.volRatio = avgBarVol > 0 ? vol / avgBarVol : 1;
      s.spark.push(next);
      if (s.spark.length > 48) s.spark.shift();
    }
  }

  private computeBreadth() {
    let up = 0;
    let total = 0;
    const sectors: Record<string, { up: number; total: number }> = {};
    for (const s of this.states.values()) {
      if (s.inst.type !== "EQUITY") continue;
      total += 1;
      const isUp = s.changeDay >= 0;
      if (isUp) up += 1;
      const bucket = (sectors[s.inst.sector] ??= { up: 0, total: 0 });
      bucket.total += 1;
      if (isUp) bucket.up += 1;
    }
    this.sectorBreadth = sectors;
    this.advancing = up;
    this.declining = total - up;
    this.breadth = total > 0 ? up / total : 0.5;
    const nifty = this.states.get("NIFTY50");
    const target = clamp(13.4 + (0.5 - this.breadth) * 9 + (nifty ? Math.abs(nifty.change5) * 2.4 : 0), 8.6, 34);
    this.vix = round(this.vix + (target - this.vix) * 0.18, 2);
    this.marketDrift = nifty ? nifty.lastReturn * 0.25 : 0;
  }

  /** Advance the market by one simulated minute. */
  advance(): CycleResult {
    this.cycle += 1;
    this.minute += 1;
    if (this.minute >= SESSION_MINUTES) {
      this.minute = 0;
      this.dayIndex += 1;
      for (const s of this.states.values()) {
        s.prevClose = s.price;
        s.open = s.price;
        s.bars = [];
        s.cumVol = 0;
        s.sumPV = 0;
        s.sumV = 0;
        s.spark = [s.price];
        s.shock = null;
        s.retrace = null;
        s.shockAccum = 0;
        s.event = null;
        s.high = s.price;
        s.low = s.price;
      }
      this.tape.unshift(`${this.marketTime} · SESSION ROLL · new trading day initialised`);
    }
    this.maybeSpawnEvents();
    for (const s of this.states.values()) {
      if (s.inst.type === "EQUITY") this.updateEquity(s);
    }
    this.updateIndices();
    this.computeBreadth();
    return {
      marketTime: this.marketTime,
      sessionDay: this.sessionDay,
      cycle: this.cycle,
      breadth: round(this.breadth * 100, 1),
      advancing: this.advancing,
      declining: this.declining,
      vix: this.vix,
      tape: this.tape.slice(0, 14),
    };
  }

  /** Fast-forward N minutes without emitting signals (used for warm-up / catch-up). */
  warmup(minutes: number, eventRate = 0.004) {
    const saved = this.eventRate;
    this.eventRate = eventRate;
    for (let i = 0; i < minutes; i += 1) this.advance();
    this.eventRate = saved;
  }

  private quote(s: SymbolState): Quote {
    const dayRange = s.high > s.low ? ((s.price - s.low) / (s.high - s.low)) * 100 : 50;
    const c5 = s.change5;
    const vr = s.volRatio;
    let state: Quote["state"] = "QUIET";
    if (c5 >= 1.2 && vr >= 1.8) state = "BREAKOUT";
    else if (c5 <= -1.2 && vr >= 1.8) state = "BREAKDOWN";
    else if (vr >= 1.5 || Math.abs(c5) >= 0.7) state = "BUILDING";
    return {
      symbol: s.inst.symbol,
      name: s.inst.name,
      sector: s.inst.sector,
      type: s.inst.type,
      price: round(s.price, 2),
      changePct: round(s.changeDay, 2),
      change5: round(c5, 2),
      change10: round(s.change10, 2),
      volumeRatio: round(vr, 2),
      vwap: round(s.vwap, 2),
      rsi: round(s.rsi, 1),
      dayRangePct: round(dayRange, 1),
      spark: s.spark.map((v) => round(v, 2)),
      state,
    };
  }

  quotes(): Quote[] {
    return Array.from(this.states.values()).map((s) => this.quote(s));
  }

  indexQuotes(): Quote[] {
    return INDEX_UNIVERSE.map((i) => this.states.get(i.symbol)).filter(Boolean).map((s) => this.quote(s!));
  }

  sectorBreadthPct(sector: string): number {
    const b = this.sectorBreadth[sector];
    return b && b.total > 0 ? round((b.up / b.total) * 100, 1) : 50;
  }

  /** Momentum detection across the whole universe for the current 1-minute bar. */
  detect(cfg: DetectConfig): Candidate[] {
    const out: Candidate[] = [];
    for (const s of this.states.values()) {
      if (s.cooldownUntil > this.cycle) continue;
      const c5 = s.change5;
      const c10 = s.change10;
      const longHit = c5 >= cfg.move5Threshold || c10 >= cfg.move10Threshold;
      const shortHit = c5 <= -cfg.move5Threshold || c10 <= -cfg.move10Threshold;
      if (!longHit && !shortHit) continue;
      const volOk = s.volRatio >= cfg.volRatioThreshold || Math.abs(c5) >= cfg.move5Threshold * 1.35;
      if (!volOk) continue;
      const direction: Direction = longHit ? "LONG" : "SHORT";
      const band = s.inst.base < 60 ? 5 : 10;
      const nearCircuit = Math.abs(s.changeDay) >= band * 0.86;
      const window = s.bars.slice(-21, -1);
      const avgBarVolume = window.length
        ? window.reduce((a, b) => a + b.v, 0) / window.length
        : s.inst.adv / SESSION_MINUTES;
      const lastBar = s.bars[s.bars.length - 1];
      out.push({
        quote: this.quote(s),
        direction,
        atrPct: round(s.atr, 3),
        gapPct: round((s.open / s.prevClose - 1) * 100, 2),
        sectorBreadth: this.sectorBreadthPct(s.inst.sector),
        event: s.event,
        minutesTraded: s.bars.length,
        nearCircuit,
        lotSize: s.inst.lotSize,
        barVolume: Math.round(lastBar?.v ?? 0),
        avgBarVolume: Math.round(avgBarVolume),
        dayVolume: Math.round(s.cumVol),
        ema20: round(s.ema20, 2),
        dayHigh: round(s.high, 2),
        dayLow: round(s.low, 2),
        prevClose: round(s.prevClose, 2),
      });
    }
    return out.sort((a, b) => Math.abs(b.quote.change5) * b.quote.volumeRatio - Math.abs(a.quote.change5) * a.quote.volumeRatio);
  }
}

interface GlobalWithEngine {
  __aqmeEngine?: MarketEngine;
}

export function getEngine(): MarketEngine {
  const g = globalThis as GlobalWithEngine;
  if (!g.__aqmeEngine) {
    const engine = new MarketEngine();
    engine.warmup(52);
    g.__aqmeEngine = engine;
  }
  return g.__aqmeEngine;
}

export function instrumentOf(symbol: string): Instrument | undefined {
  return INSTRUMENT_MAP[symbol];
}
