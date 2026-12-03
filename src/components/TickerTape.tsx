"use client";

import { useApi } from "@/components/ui";

type Quote = {
  symbol: string;
  kind: string;
  ltp: number;
  chgPct: number;
  rvol: number;
};

type TapeData = { phase: string; quotes: Quote[]; ist: string };

const phaseTone: Record<string, string> = {
  LIVE: "text-up border-up/50",
  "PRE-OPEN": "text-signal border-signal/50",
  CLOSED: "text-mute border-edge2",
  HOLIDAY: "text-mute border-edge2",
};

export function MarketBadge({ phase }: { phase: string }) {
  return (
    <span
      className={`inline-flex items-center gap-2 border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.2em] ${
        phaseTone[phase] ?? "text-mute border-edge2"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          phase === "LIVE" ? "blink bg-up" : phase === "PRE-OPEN" ? "bg-signal" : "bg-mute"
        }`}
      />
      {phase}
    </span>
  );
}

export function TickerTape() {
  const { data } = useApi<TapeData>("/api/tape", []);
  const quotes = data?.quotes ?? [];
  const run = [...quotes, ...quotes];

  return (
    <div className="tape-shell relative overflow-hidden border-y border-edge bg-coal/90">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-ink to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-ink to-transparent" />
      <div className="tape-track flex w-max items-center gap-7 py-2">
        {run.map((q, i) => {
          const up = q.chgPct >= 0;
          return (
            <span key={`${q.symbol}-${i}`} className="flex items-center gap-2 whitespace-nowrap">
              <span
                className={`text-[11px] font-semibold tracking-[0.1em] ${
                  q.kind === "INDEX" ? "text-signal" : "text-bone"
                }`}
              >
                {q.symbol}
              </span>
              <span className="tnum text-[11px] text-mute">{q.ltp.toFixed(2)}</span>
              <span className={`tnum text-[11px] ${up ? "text-up" : "text-down"}`}>
                {up ? "▲" : "▼"} {Math.abs(q.chgPct).toFixed(2)}%
              </span>
              {q.rvol > 2.5 && (
                <span className="border border-signal/50 px-1 text-[9px] text-signal">
                  {q.rvol.toFixed(1)}×V
                </span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}
