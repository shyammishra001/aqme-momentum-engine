"use client";

import { useEffect, useState } from "react";
import { MarketBadge, TickerTape } from "@/components/TickerTape";
import { useClock } from "@/components/ui";
import { LivePanel } from "@/components/panels/live";
import { BacktestPanel } from "@/components/panels/backtest";
import { LearningPanel } from "@/components/panels/learning";
import { DivePanel } from "@/components/panels/dive";
import { DeployPanel } from "@/components/panels/deploy";

type TabKey = "live" | "backtest" | "learn" | "dive" | "deploy";

const TABS: Array<{ key: TabKey; num: string; label: string; sub: string }> = [
  { key: "live", num: "01", label: "Live Signals", sub: "4-confirmation alerts" },
  { key: "backtest", num: "02", label: "5-Year Backtest Lab", sub: "rule validation + equity" },
  { key: "learn", num: "03", label: "Self-Learning", sub: "weights & GitHub logs" },
  { key: "dive", num: "04", label: "Deep-Dive Chart", sub: "candles, VWAP, news" },
  { key: "deploy", num: "05", label: "Source & Deploy", sub: "Python + secrets" },
];

function istPhase(d: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const mins = Number(get("hour")) * 60 + Number(get("minute"));
  const wd = get("weekday");
  if (wd === "Sat" || wd === "Sun") return "HOLIDAY";
  if (mins < 9 * 60 + 15) return "PRE-OPEN";
  if (mins <= 15 * 60 + 30) return "LIVE";
  return "CLOSED";
}

function Mark() {
  return (
    <svg viewBox="0 0 44 28" className="h-7 w-11" aria-hidden="true">
      <path
        d="M1 17 H9 L13 7 L19 25 L24 12 L28 17 H43"
        fill="none"
        stroke="var(--color-signal)"
        strokeWidth="2.4"
        strokeLinejoin="miter"
        strokeLinecap="square"
      />
      <path
        d="M1 22 H43"
        fill="none"
        stroke="var(--color-edge2)"
        strokeWidth="1.4"
        strokeDasharray="3 4"
      />
    </svg>
  );
}

export default function Home() {
  const [tab, setTab] = useState<TabKey>("live");
  const [phase, setPhase] = useState("PRE-OPEN");
  const now = useClock();

  useEffect(() => {
    setPhase(istPhase(now));
  }, [now]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [tab]);

  const istTime = now.toLocaleTimeString("en-GB", {
    timeZone: "Asia/Kolkata",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  return (
    <div className="min-h-screen">
      {/* ------------------------------------------------------- header */}
      <header className="sticky top-0 z-50 border-b border-edge bg-ink/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Mark />
            <div className="leading-none">
              <div className="flex items-baseline gap-2">
                <span className="font-display text-[23px] tracking-tight text-bone">
                  AlphaPulse
                </span>
                <span className="text-[13px] font-semibold tracking-[0.3em] text-signal">
                  INDIA
                </span>
              </div>
              <div className="mt-1 hidden text-[9.5px] uppercase tracking-[0.18em] text-mute sm:block">
                5-Year Backtested Quant &amp; Self-Learning Signal Engine
              </div>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <span className="hidden items-center gap-1.5 border border-edge px-2.5 py-1 text-[10px] uppercase tracking-[0.14em] text-mute md:inline-flex">
              <span className="h-1.5 w-1.5 bg-aqua" />
              INDmoney → yfinance fallback
            </span>
            <span className="hidden border border-edge px-2.5 py-1 font-mono text-[10.5px] text-mute lg:inline">
              NSE · BSE · NIFTY · BANKNIFTY · FINNIFTY
            </span>
            <span className="tnum border border-edge px-2.5 py-1 font-mono text-[11px] text-bone">
              {istTime} <span className="text-mute">IST</span>
            </span>
            <MarketBadge phase={phase} />
          </div>
        </div>
      </header>

      <TickerTape />

      {/* --------------------------------------------------------- shell */}
      <div className="mx-auto flex max-w-[1440px] flex-col gap-5 px-4 py-5 sm:px-6 lg:flex-row lg:gap-7">
        {/* rail */}
        <nav className="lg:sticky lg:top-[84px] lg:h-fit lg:w-[212px] lg:shrink-0">
          <div className="mb-2 hidden items-center justify-between lg:flex">
            <span className="text-[9.5px] uppercase tracking-[0.24em] text-mute">Modules</span>
            <span className="text-[9.5px] text-mute/70">v1.4</span>
          </div>
          <ul className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1.5 lg:overflow-visible lg:pb-0">
            {TABS.map((t) => {
              const on = tab === t.key;
              return (
                <li key={t.key} className="shrink-0 lg:shrink">
                  <button
                    onClick={() => setTab(t.key)}
                    aria-current={on ? "page" : undefined}
                    className={`group relative flex w-full items-center gap-3 border px-3.5 py-2.5 text-left transition-all ${
                      on
                        ? "border-signal/60 bg-signal/10"
                        : "border-edge bg-panel/60 hover:border-edge2 hover:bg-panel"
                    }`}
                  >
                    <span
                      className={`tnum font-mono text-[11px] ${on ? "text-signal" : "text-mute/70"}`}
                    >
                      {t.num}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block whitespace-nowrap text-[12.5px] font-medium ${
                          on ? "text-bone" : "text-mute"
                        }`}
                      >
                        {t.label}
                      </span>
                      <span className="hidden whitespace-nowrap text-[10px] text-mute/70 lg:block">
                        {t.sub}
                      </span>
                    </span>
                    {on && <span className="absolute inset-y-0 left-0 w-[3px] bg-signal" />}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-5 hidden border border-edge bg-coal/70 px-3.5 py-3 lg:block">
            <div className="text-[9.5px] uppercase tracking-[0.18em] text-mute">Engine status</div>
            <div className="mt-2.5 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="text-mute">Rule gate</span>
                <span className="tnum text-up">WR &gt; 65%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-mute">Min confirms</span>
                <span className="tnum text-bone">4 / 4</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-mute">Scan interval</span>
                <span className="tnum text-bone">10 min</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-mute">Log target</span>
                <span className="font-mono text-aqua">signals_log.csv</span>
              </div>
            </div>
            <div className="mt-3 rule-hairline h-px" />
            <p className="mt-3 text-[10px] leading-relaxed text-mute/80">
              Adaptive weights update on every WIN/LOSS evaluation.
            </p>
          </div>
        </nav>

        {/* content */}
        <main className="min-w-0 flex-1">
          {tab === "live" && <LivePanel />}
          {tab === "backtest" && <BacktestPanel />}
          {tab === "learn" && <LearningPanel />}
          {tab === "dive" && <DivePanel />}
          {tab === "deploy" && <DeployPanel />}
        </main>
      </div>

      {/* ------------------------------------------------------- footer */}
      <footer className="mt-8 border-t border-edge bg-coal/60">
        <div className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div className="max-w-xl">
              <div className="flex items-center gap-2.5">
                <Mark />
                <span className="font-display text-lg text-bone">AlphaPulse India</span>
              </div>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-mute">
                Research &amp; education ke liye banaya gaya quant terminal — yeh investment advice
                nahi hai. NSE/BSE historical accuracy par based rules hain, lekin market regime
                badal sakta hai: position sizing aur risk control aapki zimmedari hai.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-[11px] sm:grid-cols-3">
              {[
                ["Data", "INDmoney · yfinance · nsepython"],
                ["News", "Google News RSS · NSE"],
                ["Storage", "PostgreSQL + GitHub CSV"],
                ["Backtest", "5y · 7 formulas · 65% gate"],
                ["Scanner", "10m candle close"],
                ["Engine", "Multi-confirmation · self-learning"],
              ].map(([k, v]) => (
                <div key={k}>
                  <div className="text-[9.5px] uppercase tracking-[0.18em] text-mute/70">{k}</div>
                  <div className="mt-0.5 text-bone/85">{v}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-edge pt-4 text-[10px] uppercase tracking-[0.16em] text-mute/70">
            <span>AlphaPulse India · Quant Research Terminal</span>
            <span className="tnum">
              {now.toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
                timeZone: "Asia/Kolkata",
              })}
              {" · "}IST
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
