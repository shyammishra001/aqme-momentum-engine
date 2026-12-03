"use client";

import { useMemo, useState } from "react";

export type Candle = {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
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

type Props = {
  bars: Candle[];
  height?: number;
  show?: { vwap?: boolean; emas?: boolean; volume?: boolean; or?: boolean };
};

const W = 1000;

export function CandleChart({ bars, height = 400, show = {} }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const { vwap = true, emas = true, volume = true, or = true } = show;

  const g = useMemo(() => {
    if (!bars.length) return null;
    const volH = volume ? height * 0.22 : 0;
    const priceH = height - volH - 18;
    let min = Infinity;
    let max = -Infinity;
    for (const b of bars) {
      min = Math.min(min, b.low, vwap ? b.vwap : Infinity, or ? b.orLow : Infinity);
      max = Math.max(max, b.high, vwap ? b.vwap : -Infinity, or ? b.orHigh : -Infinity);
      if (emas) {
        min = Math.min(min, b.ema50);
        max = Math.max(max, b.ema50);
      }
    }
    const pad = (max - min) * 0.08 || 1;
    min -= pad;
    max += pad;
    const maxVol = Math.max(...bars.map((b) => b.volume), 1);
    const step = W / bars.length;
    const x = (i: number) => i * step + step / 2;
    const y = (p: number) => priceH - ((p - min) / (max - min)) * priceH;
    const vy = (v: number) => height - (v / maxVol) * volH;
    return { min, max, priceH, volH, step, x, y, vy, maxVol };
  }, [bars, height, vwap, emas, volume, or]);

  if (!g || !bars.length) {
    return (
      <div className="flex h-64 items-center justify-center text-[11px] uppercase tracking-[0.2em] text-mute">
        No tape loaded
      </div>
    );
  }

  const line = (pick: (b: Candle) => number) =>
    bars.map((b, i) => `${i === 0 ? "M" : "L"}${g.x(i).toFixed(1)},${g.y(pick(b)).toFixed(1)}`).join(" ");

  const hoverBar = hover !== null ? bars[hover] : null;
  const last = bars[bars.length - 1];
  const lastY = g.y(last.close);
  const gridLines = Array.from({ length: 5 }).map((_, i) => {
    const p = g.max - ((g.max - g.min) / 4) * i;
    return { p, y: g.y(p) };
  });

  return (
    <div className="relative select-none">
      <svg
        viewBox={`0 0 ${W} ${height}`}
        width="100%"
        height={height}
        preserveAspectRatio="none"
        className="block cursor-crosshair"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const rel = ((e.clientX - r.left) / r.width) * W;
          const i = Math.floor(rel / g.step);
          setHover(Math.max(0, Math.min(bars.length - 1, i)));
        }}
      >
        {/* price grid */}
        {gridLines.map((l) => (
          <line
            key={`g${l.p}`}
            x1={0}
            x2={W}
            y1={l.y}
            y2={l.y}
            stroke="var(--color-edge)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {/* opening range band */}
        {or && (
          <rect
            x={0}
            y={g.y(bars[0].orHigh)}
            width={W}
            height={Math.max(2, g.y(bars[0].orLow) - g.y(bars[0].orHigh))}
            fill="rgba(76,201,192,0.06)"
            stroke="rgba(76,201,192,0.35)"
            strokeWidth={1}
            strokeDasharray="4 6"
            vectorEffect="non-scaling-stroke"
          />
        )}

        {/* volume */}
        {volume &&
          bars.map((b, i) => {
            const up = b.close >= b.open;
            const top = g.vy(b.volume);
            return (
              <rect
                key={`v${i}`}
                x={g.x(i) - g.step * 0.3}
                y={top}
                width={g.step * 0.6}
                height={Math.max(1, height - 18 - top)}
                fill={up ? "rgba(53,199,122,0.35)" : "rgba(229,72,77,0.35)"}
              />
            );
          })}

        {/* candles */}
        {bars.map((b, i) => {
          const up = b.close >= b.open;
          const col = up ? "var(--color-up)" : "var(--color-down)";
          const bodyTop = g.y(Math.max(b.open, b.close));
          const bodyH = Math.max(1.2, Math.abs(g.y(b.open) - g.y(b.close)));
          const bw = Math.max(1.6, g.step * 0.62);
          return (
            <g key={`c${i}`} opacity={hover !== null && hover !== i ? 0.55 : 1}>
              <line
                x1={g.x(i)}
                x2={g.x(i)}
                y1={g.y(b.high)}
                y2={g.y(b.low)}
                stroke={col}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <rect
                x={g.x(i) - bw / 2}
                y={bodyTop}
                width={bw}
                height={bodyH}
                fill={up ? col : col}
                opacity={up ? 0.95 : 0.95}
                stroke={col}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          );
        })}

        {/* overlays */}
        {vwap && (
          <path
            d={line((b) => b.vwap)}
            fill="none"
            stroke="var(--color-signal)"
            strokeWidth={1.6}
            strokeDasharray="6 4"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {emas && (
          <>
            <path
              d={line((b) => b.ema9)}
              fill="none"
              stroke="var(--color-aqua)"
              strokeWidth={1.4}
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={line((b) => b.ema21)}
              fill="none"
              stroke="#9fb4bb"
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={line((b) => b.ema50)}
              fill="none"
              stroke="var(--color-signal-dim)"
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
            />
          </>
        )}

        {/* last price marker */}
        <line
          x1={0}
          x2={W}
          y1={lastY}
          y2={lastY}
          stroke="var(--color-signal)"
          strokeWidth={1}
          strokeDasharray="2 4"
          vectorEffect="non-scaling-stroke"
        />

        {/* crosshair */}
        {hover !== null && (
          <line
            x1={g.x(hover)}
            x2={g.x(hover)}
            y1={0}
            y2={height}
            stroke="var(--color-bone)"
            strokeWidth={1}
            opacity={0.35}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>

      {/* HTML price axis (unstretched) */}
      <div className="pointer-events-none absolute inset-y-0 right-0 w-16">
        {gridLines.map((l) => (
          <span
            key={`t${l.p}`}
            className="tnum absolute right-1 -translate-y-1/2 bg-panel/80 px-1 text-[9.5px] text-mute"
            style={{ top: `${(l.y / height) * 100}%` }}
          >
            {l.p.toFixed(2)}
          </span>
        ))}
        <span
          className="tnum absolute right-1 -translate-y-1/2 bg-signal px-1 text-[9.5px] font-semibold text-ink"
          style={{ top: `${(lastY / height) * 100}%` }}
        >
          {last.close.toFixed(2)}
        </span>
      </div>

      {/* legend */}
      <div className="pointer-events-none absolute left-2 top-1.5 flex flex-wrap gap-3 text-[9.5px] uppercase tracking-[0.14em]">
        {vwap && <span className="text-signal">— VWAP 20</span>}
        {emas && (
          <>
            <span className="text-aqua">— EMA 9</span>
            <span className="text-[#9fb4bb]">— EMA 21</span>
            <span className="text-signal-dim">— EMA 50</span>
          </>
        )}
        {or && <span className="text-aqua/80">▨ 15-min OR</span>}
      </div>

      {/* OHLC readout */}
      <div className="pointer-events-none absolute left-2 bottom-1 flex flex-wrap items-center gap-x-3 gap-y-1 bg-ink/85 px-2 py-1 text-[10px] text-mute">
        {hoverBar ? (
          <>
            <span className="tnum text-bone">
              {new Date(hoverBar.ts * 60000).toLocaleString("en-GB", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "Asia/Kolkata",
                hour12: false,
              })}
            </span>
            <span className="tnum">O {hoverBar.open.toFixed(2)}</span>
            <span className="tnum">H {hoverBar.high.toFixed(2)}</span>
            <span className="tnum">L {hoverBar.low.toFixed(2)}</span>
            <span className={`tnum ${hoverBar.close >= hoverBar.open ? "text-up" : "text-down"}`}>
              C {hoverBar.close.toFixed(2)}
            </span>
            <span className="tnum text-signal">VWAP {hoverBar.vwap.toFixed(2)}</span>
            <span className="tnum">RSI {hoverBar.rsi.toFixed(0)}</span>
            <span className="tnum">ADX {hoverBar.adx.toFixed(0)}</span>
            <span className="tnum text-aqua">RVOL {hoverBar.rvol.toFixed(2)}×</span>
          </>
        ) : (
          <span className="uppercase tracking-[0.18em]">Hover the tape for OHLC · {bars.length} candles</span>
        )}
      </div>
    </div>
  );
}
