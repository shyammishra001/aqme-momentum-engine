"use client";

import Image from "next/image";
import { useState } from "react";
import { Bar, Chip, Dial, ErrorBox, Kicker, Lamps, Loading, Panel, Stat, useApi } from "@/components/ui";

type Signal = {
  id: number;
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
  status: string;
  reason: string;
  confirmations: Record<string, boolean>;
  createdAt: string;
  closedAt: string | null;
};

type Resp = {
  open: Signal[];
  recent: Signal[];
  stats: { open: number; wins: number; losses: number; winRate: number; avgConfidence: number };
};

const rr = (s: Signal) => {
  const risk = Math.abs(s.entry - s.stopLoss) || 1;
  return Math.round((Math.abs(s.target1 - s.entry) / risk) * 100) / 100;
};

const ageOf = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ${m % 60}m ago`;
};

function SignalCard({ s }: { s: Signal }) {
  const bull = s.direction === "BULLISH";
  const seg = s.reason.split(" · ");
  const lamps = [
    {
      key: "tech",
      on: Boolean(s.confirmations.technical),
      title: "Technical",
      detail: seg[1] ?? "Price + EMA + VWAP stack",
    },
    {
      key: "vol",
      on: Boolean(s.confirmations.volume),
      title: "Volume",
      detail: seg[0] ?? "RVOL > 2.5×",
    },
    {
      key: "idx",
      on: Boolean(s.confirmations.indexAlign),
      title: "Index",
      detail: seg[3] ?? "Parent index aligned",
    },
    {
      key: "cat",
      on: Boolean(s.confirmations.catalyst),
      title: "Catalyst",
      detail: (seg[4] ?? "Catalyst check").replace(/^Catalyst:\s*/, ""),
    },
  ];

  return (
    <article className="rise border border-edge bg-panel">
      <header
        className={`flex flex-wrap items-start justify-between gap-4 border-b border-edge px-4 py-3.5 ${
          bull ? "bg-up/[0.06]" : "bg-down/[0.06]"
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={bull ? "up" : "down"}>{s.direction}</Chip>
            <Chip tone="neutral">{s.instrument}</Chip>
            {s.status === "OPEN" ? (
              <Chip tone="signal">OPEN</Chip>
            ) : (
              <Chip tone={s.status === "WIN" ? "up" : "down"}>{s.status}</Chip>
            )}
          </div>
          <h3 className="mt-2 font-mono text-2xl font-semibold tracking-tight text-bone">
            {s.symbol}
          </h3>
          <p className="text-[12px] text-mute">
            {s.name} · logged {ageOf(s.createdAt)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Dial value={s.confidence} size={104} />
        </div>
      </header>

      <Lamps lamps={lamps} />

      <div className="grid grid-cols-2 gap-px bg-edge sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Entry", s.entry.toFixed(2), "bone"],
          ["Stop Loss", s.stopLoss.toFixed(2), "down"],
          ["Target 1", s.target1.toFixed(2), "up"],
          ["Target 2", s.target2.toFixed(2), "up"],
          ["R : R", `1 : ${rr(s).toFixed(2)}`, "signal"],
          ["Formula", s.formula, "aqua"],
        ].map(([label, value, tone]) => (
          <div key={label as string} className="bg-coal px-3 py-2.5">
            <div className="text-[9.5px] uppercase tracking-[0.16em] text-mute">{label}</div>
            <div
              className={`tnum mt-1 truncate text-[15px] font-medium ${
                tone === "up"
                  ? "text-up"
                  : tone === "down"
                    ? "text-down"
                    : tone === "signal"
                      ? "text-signal"
                      : tone === "aqua"
                        ? "text-aqua"
                        : "text-bone"
              }`}
            >
              {value}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-3 px-4 py-3.5">
        <div>
          <div className="mb-1.5 text-[9.5px] uppercase tracking-[0.2em] text-signal">
            Exact reason — why this move
          </div>
          <p className="font-mono text-[11.5px] leading-relaxed text-bone/85">{s.reason}</p>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-edge pt-2.5">
          <span className="text-[10px] uppercase tracking-[0.16em] text-mute">
            Confirmed strength
          </span>
          <div className="w-40">
            <Bar pct={s.confidence} tone={bull ? "up" : "down"} />
          </div>
        </div>
      </div>
    </article>
  );
}

export function LivePanel() {
  const { data, error, loading, reload } = useApi<Resp>("/api/signals", []);
  const [scanning, setScanning] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const scan = async () => {
    setScanning(true);
    setNote(null);
    try {
      const r = await fetch("/api/signals", { method: "POST" });
      const j = (await r.json()) as Resp & {
        scan: { inserted: Signal[]; scanned: number; skipped: number };
      };
      setNote(
        j.scan.inserted.length
          ? `${j.scan.inserted.length} new high-confirmation signal(s) locked · ${j.scan.scanned} symbols scanned`
          : `No fresh 4/4 trigger · ${j.scan.scanned} symbols scanned, ${j.scan.skipped} already firing or unconfirmed`,
      );
      await reload();
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* ---------------------------------------------------------- hero */}
      <div className="relative isolate overflow-hidden border border-edge">
        <Image
          src="/images/desk.jpg"
          alt="Pre-open trading desk"
          fill
          priority
          sizes="(max-width: 1200px) 100vw, 1100px"
          className="object-cover object-center opacity-[0.55]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/85 to-ink/25" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-transparent to-ink/60" />
        <div className="relative px-5 py-8 sm:px-8 sm:py-12">
          <Kicker>01 — Live High-Confirmation Signals</Kicker>
          <h1 className="mt-3 max-w-3xl font-display text-[42px] leading-[0.98] tracking-tight text-bone sm:text-[64px]">
            Four lamps latch.
            <span className="italic text-signal"> Then the order fires.</span>
          </h1>
          <p className="mt-4 max-w-xl text-[13.5px] leading-relaxed text-mute">
            Scanner har 10-minute candle close par check karta hai — sirf tab signal jaata hai jab
            Technical + Volume + Index + Catalyst, chaaro confirmations ek saath match karein.
            Har card ke saath entry, ATR-based stop loss, do targets aur exact reason.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={scan}
              disabled={scanning}
              className="group inline-flex items-center gap-2.5 border border-signal bg-signal px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-ink transition-all hover:bg-signal/85 disabled:opacity-50"
            >
              <span className={`h-1.5 w-1.5 bg-ink ${scanning ? "blink" : ""}`} />
              {scanning ? "Scanning tape…" : "Run 10-min scan"}
            </button>
            <a
              href="/api/log"
              download="signals_log.csv"
              className="inline-flex items-center gap-2 border border-edge2 px-4 py-2.5 text-[11px] uppercase tracking-[0.18em] text-mute transition-colors hover:border-signal hover:text-signal"
            >
              ↓ signals_log.csv
            </a>
            {note && (
              <span className="max-w-md text-[11.5px] leading-snug text-aqua">{note}</span>
            )}
          </div>
        </div>
      </div>

      {/* --------------------------------------------------- stats strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Open signals" value={data?.stats.open ?? "—"} sub="awaiting target / SL" />
        <Stat
          label="Live win rate"
          value={data ? `${data.stats.winRate.toFixed(1)}%` : "—"}
          sub={`${data?.stats.wins ?? 0} WIN · ${data?.stats.losses ?? 0} LOSS`}
          tone="up"
        />
        <Stat
          label="Avg confidence"
          value={data ? `${data.stats.avgConfidence}%` : "—"}
          sub="backtest × confirmations"
          tone="signal"
        />
        <Stat label="Min confirmations" value="4 / 4" sub="hard gate, no exceptions" tone="aqua" />
        <Stat label="Rules live" value="> 65% WR" sub="historical gate from backtest" />
      </div>

      {loading && <Panel><Loading label="Feeding the scanner" /></Panel>}
      {error && <ErrorBox msg={error} />}

      {/* --------------------------------------------------- signal cards */}
      {data && data.open.length === 0 && !loading && (
        <Panel label="Active alerts">
          <div className="px-5 py-10 text-center text-[12px] text-mute">
            No open 4/4 signal right now — the scanner only fires on a full lock.
            <button onClick={scan} className="ml-2 text-signal underline underline-offset-4">
              Re-scan
            </button>
          </div>
        </Panel>
      )}

      <div className="grid gap-5 xl:grid-cols-2">
        {data?.open.map((s) => (
          <SignalCard key={s.id} s={s} />
        ))}
      </div>

      {/* ---------------------------------------------------- closed book */}
      {data && data.recent.length > 0 && (
        <Panel
          label="Settled signals — last 24 logged"
          right={
            <a href="/api/log" className="text-[10px] uppercase tracking-[0.16em] text-signal hover:underline">
              open full CSV →
            </a>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="border-b border-edge text-[9.5px] uppercase tracking-[0.16em] text-mute">
                  <th className="px-4 py-2 font-medium">Logged</th>
                  <th className="px-4 py-2 font-medium">Asset</th>
                  <th className="px-4 py-2 font-medium">Dir</th>
                  <th className="px-4 py-2 font-medium">Entry</th>
                  <th className="px-4 py-2 font-medium">SL</th>
                  <th className="px-4 py-2 font-medium">T1</th>
                  <th className="px-4 py-2 font-medium">Formula</th>
                  <th className="px-4 py-2 font-medium">Conf</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((s) => (
                  <tr key={s.id} className="border-b border-edge/60 hover:bg-panel2/70">
                    <td className="tnum px-4 py-2 text-[11px] text-mute">
                      {new Date(s.createdAt).toLocaleString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: "Asia/Kolkata",
                        hour12: false,
                      })}
                    </td>
                    <td className="px-4 py-2 font-mono text-[12px] text-bone">{s.symbol}</td>
                    <td
                      className={`px-4 py-2 text-[11px] ${s.direction === "BULLISH" ? "text-up" : "text-down"}`}
                    >
                      {s.direction === "BULLISH" ? "▲ BUY" : "▲ SELL".replace("▲", "▼")}
                    </td>
                    <td className="tnum px-4 py-2 text-[11px] text-bone">{s.entry.toFixed(2)}</td>
                    <td className="tnum px-4 py-2 text-[11px] text-down">{s.stopLoss.toFixed(2)}</td>
                    <td className="tnum px-4 py-2 text-[11px] text-up">{s.target1.toFixed(2)}</td>
                    <td className="px-4 py-2 font-mono text-[11px] text-aqua">{s.formula}</td>
                    <td className="tnum px-4 py-2 text-[11px] text-signal">{s.confidence}%</td>
                    <td className="px-4 py-2">
                      <Chip tone={s.status === "WIN" ? "up" : s.status === "LOSS" ? "down" : "signal"}>
                        {s.status}
                      </Chip>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
