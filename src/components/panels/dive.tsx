"use client";

import { useState } from "react";
import { CandleChart, type Candle } from "@/components/CandleChart";
import { Chip, ErrorBox, Kicker, Loading, Panel, Stat, useApi } from "@/components/ui";

type Meta = {
  symbol: string;
  name: string;
  kind: string;
  parent: string;
  sector: string;
  lot: number;
};

type News = {
  id: number;
  symbol: string;
  headline: string;
  source: string;
  tag: string;
  sentiment: string;
  publishedAt: string;
  url: string;
};

type SignalLite = {
  id: number;
  direction: string;
  status: string;
  confidence: number;
  entry: number;
  createdAt: string;
  reason: string;
};

type Resp = {
  meta: Meta;
  parent: string;
  bars: Candle[];
  indexBars: Candle[];
  feed: News[];
  indexFeed: News[];
  related: SignalLite[];
  stats: {
    ltp: number;
    dayChg: number;
    dayChgPct: number;
    vwap: number;
    rvol: number;
    rsi: number;
    adx: number;
    atr: number;
    ema9: number;
    ema21: number;
    ema50: number;
    orHigh: number;
    orLow: number;
  } | null;
};

const CHIPS = [
  "RELIANCE",
  "HDFCBANK",
  "ICICIBANK",
  "SBIN",
  "INFY",
  "TCS",
  "LT",
  "BHARTIARTL",
  "TATAMOTORS",
  "MARUTI",
  "SUNPHARMA",
  "ADANIENT",
  "NIFTY 50",
  "BANKNIFTY",
];

export function DivePanel() {
  const [symbol, setSymbol] = useState("RELIANCE");
  const [show, setShow] = useState({ vwap: true, emas: true, volume: true, or: true });
  const { data, error, loading } = useApi<Resp>(`/api/chart?symbol=${encodeURIComponent(symbol)}`, [symbol]);

  const toggle = (k: keyof typeof show) => setShow((s) => ({ ...s, [k]: !s[k] }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Kicker>04 — Interactive Deep-Dive Chart</Kicker>
        <span className="ml-auto text-[10px] uppercase tracking-[0.16em] text-mute">
          candlestick · VWAP · EMAs · volume · news
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {CHIPS.map((c) => (
          <button
            key={c}
            onClick={() => setSymbol(c)}
            className={`border px-3 py-1.5 font-mono text-[11.5px] tracking-wide transition-all ${
              symbol === c
                ? "border-signal bg-signal text-ink"
                : "border-edge text-mute hover:border-signal hover:text-signal"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {loading && <Panel><Loading label={`Loading ${symbol} tape`} /></Panel>}
      {error && <ErrorBox msg={error} />}

      {data && data.stats && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            <Stat
              label={`${data.meta.symbol} LTP`}
              value={data.stats.ltp.toFixed(2)}
              sub={`${data.meta.sector} · lot ${data.meta.lot}`}
              tone={data.stats.dayChg >= 0 ? "up" : "down"}
            />
            <Stat
              label="Day change"
              value={`${data.stats.dayChg >= 0 ? "+" : ""}${data.stats.dayChgPct.toFixed(2)}%`}
              sub={`${data.stats.dayChg >= 0 ? "+" : ""}${data.stats.dayChg.toFixed(2)}`}
              tone={data.stats.dayChg >= 0 ? "up" : "down"}
            />
            <Stat label="VWAP 20" value={data.stats.vwap.toFixed(2)} sub={data.stats.ltp > data.stats.vwap ? "price above VWAP" : "price below VWAP"} tone="signal" />
            <Stat label="RVOL" value={`${data.stats.rvol.toFixed(2)}×`} sub={data.stats.rvol > 2.5 ? "abnormal surge" : "normal participation"} tone={data.stats.rvol > 2.5 ? "signal" : "bone"} />
            <Stat label="RSI 14" value={data.stats.rsi.toFixed(0)} sub={data.stats.rsi > 75 ? "overbought zone" : data.stats.rsi >= 58 ? "momentum band" : "neutral"} tone="aqua" />
            <Stat label="ADX 14" value={data.stats.adx.toFixed(0)} sub={data.stats.adx > 22 ? "strong trend" : "weak trend"} tone={data.stats.adx > 22 ? "up" : "bone"} />
            <Stat label="ATR 14" value={data.stats.atr.toFixed(2)} sub="SL = 1.2 × ATR" />
            <Stat
              label="EMA stack"
              value={data.stats.ema9 > data.stats.ema21 && data.stats.ema21 > data.stats.ema50 ? "9>21>50" : data.stats.ema9 < data.stats.ema21 && data.stats.ema21 < data.stats.ema50 ? "9<21<50" : "mixed"}
              sub={`parent: ${data.parent}`}
              tone="bone"
            />
          </div>

          <Panel
            label={`${data.meta.name} — 10-minute intraday tape`}
            right={
              <div className="flex flex-wrap gap-1.5">
                {(["vwap", "emas", "volume", "or"] as const).map((k) => (
                  <button
                    key={k}
                    onClick={() => toggle(k)}
                    className={`border px-2 py-1 text-[9.5px] uppercase tracking-[0.14em] transition-colors ${
                      show[k] ? "border-signal/60 text-signal" : "border-edge text-mute/70"
                    }`}
                  >
                    {k === "or" ? "15m OR" : k}
                  </button>
                ))}
              </div>
            }
          >
            <CandleChart bars={data.bars} height={430} show={show} />
          </Panel>

          <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
            <Panel label={`Catalyst feed — ${data.meta.symbol} + index`} right={<span className="text-[10px] uppercase tracking-[0.14em] text-mute">Google News RSS · NSE announcements</span>}>
              <ul className="divide-y divide-edge">
                {[...data.feed, ...data.indexFeed]
                  .sort((a, b) => +new Date(b.publishedAt) - +new Date(a.publishedAt))
                  .slice(0, 9)
                  .map((n) => (
                    <li key={`${n.id}-${n.headline.slice(0, 12)}`} className="group px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Chip
                          tone={
                            n.sentiment === "POSITIVE" ? "up" : n.sentiment === "NEGATIVE" ? "down" : "neutral"
                          }
                        >
                          {n.sentiment}
                        </Chip>
                        <Chip tone="signal">{n.tag}</Chip>
                        <span className="text-[10px] uppercase tracking-[0.14em] text-mute">
                          {n.source}
                        </span>
                        <span className="tnum ml-auto text-[10px] text-mute/80">
                          {new Date(n.publishedAt).toLocaleString("en-GB", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                            timeZone: "Asia/Kolkata",
                            hour12: false,
                          })}
                        </span>
                      </div>
                      <a
                        href={n.url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 block text-[13px] leading-snug text-bone/90 underline-offset-2 hover:text-signal hover:underline"
                      >
                        {n.headline}
                      </a>
                    </li>
                  ))}
              </ul>
            </Panel>

            <Panel label={`Signal history — ${data.meta.symbol}`}>
              {data.related.length === 0 ? (
                <p className="px-4 py-8 text-center text-[12px] text-mute">
                  No signal logged for this instrument yet.
                </p>
              ) : (
                <ul className="divide-y divide-edge">
                  {data.related.map((s) => (
                    <li key={s.id} className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Chip tone={s.direction === "BULLISH" ? "up" : "down"}>{s.direction}</Chip>
                        <Chip
                          tone={s.status === "WIN" ? "up" : s.status === "LOSS" ? "down" : "signal"}
                        >
                          {s.status}
                        </Chip>
                        <span className="tnum ml-auto text-[11.5px] text-signal">{s.confidence}%</span>
                      </div>
                      <p className="tnum mt-1.5 text-[11.5px] text-mute">
                        entry {s.entry.toFixed(2)} ·{" "}
                        {new Date(s.createdAt).toLocaleString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Asia/Kolkata",
                          hour12: false,
                        })}
                      </p>
                      <p className="mt-1 line-clamp-3 font-mono text-[10.5px] leading-relaxed text-mute/85">
                        {s.reason}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
