"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useEngine } from "@/components/EngineContext";
import { Badge, Btn, CopyBtn, EmptyState, KeyValue, Meter, Panel, ScoreDial, Sparkline, Stat, Tabs, type Tone } from "@/components/ui";
import { getJson, postJson, timeAgo } from "@/lib/client";
import { compactVolume, pct } from "@/lib/indicators";
import type { SignalRecord, Stats } from "@/lib/types";

function dirTone(d: string): Tone {
  return d === "LONG" ? "long" : "short";
}

function outcomeTone(o: string | null): Tone {
  if (o === "WIN") return "long";
  if (o === "LOSS") return "short";
  if (o === "SCRATCH") return "aqua";
  return "neutral";
}

function SignalCard({ sig, expanded, onToggle, onSent }: { sig: SignalRecord; expanded: boolean; onToggle: () => void; onSent: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const r = sig.research;
  const long = sig.direction === "LONG";

  const send = async () => {
    setBusy(true);
    setNote(null);
    try {
      const res = await postJson<{ ok: boolean; error?: string; preview?: string; messageId?: number }>(
        `/api/signals/${sig.id}/telegram`,
      );
      setNote(`✅ Delivered to Telegram (message id ${res.messageId ?? "—"}). Check your phone.`);
      onSent();
    } catch (err) {
      setNote(`⚠️ ${err instanceof Error ? err.message : "Telegram push failed"}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="rise relative overflow-hidden rounded-lg border border-line bg-ink-900/85 panel-sheen">
      <div className={`absolute inset-y-0 left-0 w-[3px] ${long ? "bg-long" : "bg-short"}`} />
      <header className="flex flex-wrap items-start gap-3 border-b border-line-soft px-4 py-3">
        <ScoreDial score={sig.score} grade={sig.grade} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-[17px] font-700 tracking-[0.04em] text-chalk">{sig.symbol}</h3>
            <Badge tone={dirTone(sig.direction)}>{sig.call}</Badge>
            <Badge tone={sig.status === "OPEN" ? "amber" : outcomeTone(sig.outcome)}>
              {sig.status === "RESOLVED" ? `${sig.outcome}` : sig.status}
            </Badge>
            {sig.telegramSent && <Badge tone="aqua">telegram ✓</Badge>}
          </div>
          <div className="mt-0.5 truncate text-[12px] text-fog">
            {sig.instrument} · {sig.sector} · {sig.type}
          </div>
          <div className="tnum mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-fog/75">
            {sig.marketTime} IST · {sig.sessionDay} · logged {timeAgo(sig.createdAt)}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <Sparkline data={sig.spark} tone={long ? "long" : "short"} width={124} height={40} />
          <div className={`tnum text-[13px] font-600 ${long ? "text-long" : "text-short"}`}>{pct(sig.change5)} / 5min</div>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-px bg-line-soft/60 sm:grid-cols-4">
        {[
          { k: "Entry", v: sig.entry.toFixed(2), tone: "text-chalk" },
          { k: "Target", v: sig.target.toFixed(2), tone: "text-long" },
          { k: "Stop loss", v: sig.stopLoss.toFixed(2), tone: "text-short" },
          { k: `R:R · ${sig.horizonMin}m`, v: r.plan.riskReward.toFixed(2), tone: "text-amber-signal" },
        ].map((c) => (
          <div key={c.k} className="bg-ink-900 px-3 py-2">
            <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-fog">{c.k}</div>
            <div className={`tnum text-[15px] font-600 ${c.tone}`}>{c.v}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-3 px-4 py-3 sm:grid-cols-3">
        <div className="rounded border border-line bg-ink-850/70 p-2.5">
          <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-fog">Volume surge</div>
          <div className="tnum text-[16px] font-600 text-amber-signal">{sig.volumeRatio.toFixed(2)}x</div>
          <div className="text-[10.5px] leading-snug text-fog">
            {compactVolume(r.volumeSurge.barVolume)} last bar vs {compactVolume(r.volumeSurge.avgVolume)} avg
          </div>
        </div>
        <div className="rounded border border-line bg-ink-850/70 p-2.5">
          <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-fog">VWAP status</div>
          <div className={`tnum text-[16px] font-600 ${r.vwap.position === "ABOVE" ? "text-long" : "text-short"}`}>
            {r.vwap.position} · ₹{sig.vwap.toFixed(2)}
          </div>
          <div className="text-[10.5px] leading-snug text-fog">{pct(r.vwap.deviationPct)} deviation</div>
        </div>
        <div className="rounded border border-line bg-ink-850/70 p-2.5">
          <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-fog">RSI (1-min, 14)</div>
          <div
            className={`tnum text-[16px] font-600 ${
              r.rsi.zone === "MOMENTUM" ? "text-long" : r.rsi.zone === "OVERBOUGHT" ? "text-amber-signal" : r.rsi.zone === "OVERSOLD" ? "text-short" : "text-chalk"
            }`}
          >
            {sig.rsi.toFixed(1)} · {r.rsi.zone}
          </div>
          <div className="text-[10.5px] leading-snug text-fog">momentum zone 60-80 for longs</div>
        </div>
      </div>

      <div className="border-t border-line-soft px-4 py-3">
        <div className="flex items-start gap-2">
          <span className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.18em] text-amber-signal">why did it move</span>
          <div className="ml-auto flex items-center gap-2">
            <Meter value={r.catalyst.confidence / 100} tone="amber" />
            <span className="tnum text-[11px] text-amber-signal">{r.catalyst.confidence.toFixed(0)}%</span>
          </div>
        </div>
        <div className="mt-1 font-display text-[14px] font-600 tracking-wide text-chalk">
          {r.catalyst.label} <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-fog">· {r.catalyst.type.replace(/_/g, " ")}</span>
        </div>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-chalk/85">{r.catalyst.hypothesis}</p>
        <div className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-fog/80">source: {r.catalyst.source}</div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line-soft bg-ink-950/40 px-4 py-2.5">
        <Btn variant={long ? "long" : "short"} size="md" loading={busy} onClick={() => void send()}>
          send to telegram
        </Btn>
        <Btn onClick={onToggle}>{expanded ? "hide research breakdown" : "show research breakdown"}</Btn>
        <CopyBtn text={r.summary} label="copy summary" />
        {sig.outcomePct !== null && (
          <Badge tone={outcomeTone(sig.outcome)}>
            outcome {sig.outcomePct >= 0 ? "+" : ""}
            {sig.outcomePct.toFixed(2)}%
          </Badge>
        )}
        {sig.telegramError && <span className="font-mono text-[10px] text-short">{sig.telegramError}</span>}
      </div>
      {note && <div className="border-t border-line-soft bg-ink-950/60 px-4 py-2 font-mono text-[11px] text-aqua">{note}</div>}

      {expanded && (
        <div className="space-y-4 border-t border-line px-4 py-4">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-amber-signal/85">research summary</div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-chalk/90">{r.summary}</p>
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            <div className="rounded border border-line bg-ink-850/60 p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">multi-factor score build-up</div>
              <div className="mt-2 space-y-2">
                {r.factorTable.map((f) => (
                  <div key={f.key}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11.5px] text-chalk/90">{f.label}</span>
                      <span className="tnum text-[10.5px] text-fog">
                        w {f.weight.toFixed(3)} · +{f.contribution.toFixed(1)} pts
                      </span>
                    </div>
                    <Meter value={f.value} tone={f.value >= 0.7 ? "long" : f.value >= 0.4 ? "amber" : "short"} />
                    <div className="tnum mt-0.5 text-[10px] text-fog/85">{f.raw}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div className="rounded border border-line bg-ink-850/60 p-3">
                <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">evidence chain</div>
                <ul className="mt-2 space-y-1.5">
                  {r.catalyst.evidence.map((e, i) => (
                    <li key={i} className="flex gap-2 text-[11.5px] leading-snug text-chalk/85">
                      <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-amber-signal" />
                      {e}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded border border-short/25 bg-short/5 p-3">
                <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-short">risk flags</div>
                <ul className="mt-2 space-y-1.5">
                  {r.risks.map((k, i) => (
                    <li key={i} className="flex gap-2 text-[11.5px] leading-snug text-chalk/85">
                      <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-short" />
                      {k}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <div className="rounded border border-line bg-ink-850/60 p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">volume verdict</div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-chalk/85">{r.volumeSurge.verdict}</p>
            </div>
            <div className="rounded border border-line bg-ink-850/60 p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">VWAP verdict</div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-chalk/85">{r.vwap.verdict}</p>
            </div>
            <div className="rounded border border-line bg-ink-850/60 p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">RSI verdict</div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-chalk/85">{r.rsi.verdict}</p>
            </div>
          </div>

          <div className="rounded border border-line bg-ink-850/60 p-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">execution plan</div>
            <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
              <KeyValue k="Entry" v={r.plan.entry.toFixed(2)} />
              <KeyValue k="Target" v={r.plan.target.toFixed(2)} tone="long" />
              <KeyValue k="Stop loss" v={r.plan.stop.toFixed(2)} tone="short" />
              <KeyValue k="Horizon" v={`${r.plan.horizonMin} market minutes`} />
              <KeyValue k="Risk : Reward" v={`1 : ${r.plan.riskReward.toFixed(2)}`} tone="amber" />
              <KeyValue k="Position sizing" v={r.plan.sizing} />
            </div>
          </div>

          <div className="rounded border border-line bg-ink-850/60 p-3">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">telegram payload preview</div>
            <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap rounded bg-ink-950/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-fog">
              {`⚡ AQME MOMENTUM SIGNAL · Grade ${sig.grade} (${sig.score.toFixed(1)}/100)\n\n${
                long ? "🟢 CALL / BUY" : "🔴 PUT / SELL"
              }\n${sig.symbol} — ${sig.instrument}\n🏷 ${sig.sector} · ${sig.marketTime} IST\n\n💰 Entry: ${sig.entry}\n🎯 Target: ${sig.target}\n🛑 Stop: ${sig.stopLoss}\n⏱ ${sig.horizonMin} min · R:R ${r.plan.riskReward}\n\n📊 5m ${sig.change5}% · 10m ${sig.change10}%\n📦 Volume ${sig.volumeRatio}x · VWAP ${sig.vwap} (${r.vwap.position}) · RSI ${sig.rsi}\n\n🧠 ${r.catalyst.label} (${r.catalyst.confidence}%)\n${r.catalyst.hypothesis}`}
            </pre>
          </div>
        </div>
      )}
    </article>
  );
}

export default function SignalsPage() {
  const { newSignalTick, snapshot } = useEngine();
  const [rows, setRows] = useState<SignalRecord[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [status, setStatus] = useState("ALL");
  const [direction, setDirection] = useState("ALL");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [bulkNote, setBulkNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await getJson<{ signals: SignalRecord[]; stats: Stats }>(`/api/signals?limit=80&status=${status}`);
      setRows(res.signals);
      setStats(res.stats);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load, newSignalTick]);

  useEffect(() => {
    const t = setInterval(() => void load(), 9000);
    return () => clearInterval(t);
  }, [load]);

  const filtered = useMemo(
    () => (direction === "ALL" ? rows : rows.filter((r) => r.direction === direction)),
    [rows, direction],
  );

  const counts = useMemo(
    () => ({
      all: rows.length,
      open: rows.filter((r) => r.status === "OPEN").length,
      resolved: rows.filter((r) => r.status === "RESOLVED").length,
      longs: rows.filter((r) => r.direction === "LONG").length,
      shorts: rows.filter((r) => r.direction === "SHORT").length,
    }),
    [rows],
  );

  const pushAllUnsent = async () => {
    const pending = rows.filter((r) => !r.telegramSent).slice(0, 5);
    if (pending.length === 0) {
      setBulkNote("Nothing pending — every visible signal has already been pushed.");
      return;
    }
    setBulkNote(`Pushing ${pending.length} signal(s)…`);
    let ok = 0;
    let lastErr = "";
    for (const p of pending) {
      try {
        await postJson(`/api/signals/${p.id}/telegram`);
        ok += 1;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : "failed";
      }
    }
    setBulkNote(`Pushed ${ok}/${pending.length} to Telegram${lastErr ? ` · last error: ${lastErr}` : ""}`);
    void load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-signal/85">Modules 02 + 03</div>
          <h1 className="font-display text-[26px] font-700 leading-tight tracking-[0.02em] text-chalk">
            Signal Desk &amp; Research Breakdown
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-fog">
            Every qualified burst becomes a card: exact direction (CALL/BUY or PUT/SELL), target, stop, and the
            root-cause hypothesis — volume surge, VWAP/RSI posture and the catalyst behind the move. One click pushes it
            to Telegram.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Btn variant="primary" size="md" onClick={() => void pushAllUnsent()}>
            push all unsent to telegram
          </Btn>
          <Btn size="md" onClick={() => void load()} loading={loading}>
            refresh
          </Btn>
        </div>
      </div>

      {bulkNote && <div className="rounded border border-aqua/35 bg-aqua/8 px-3 py-2 font-mono text-[11px] text-aqua">{bulkNote}</div>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Visible signals" value={counts.all} sub={`${counts.longs} long · ${counts.shorts} short`} tone="amber" />
        <Stat label="Open now" value={counts.open} sub="inside 15-min horizon" tone="aqua" />
        <Stat label="Win rate" value={`${(stats?.winRate ?? 0).toFixed(1)}%`} sub={`${stats?.wins ?? 0}W / ${stats?.losses ?? 0}L`} tone={(stats?.winRate ?? 0) >= 55 ? "long" : "short"} />
        <Stat label="Avg score" value={(stats?.avgScore ?? 0).toFixed(1)} sub="adaptive-weighted" tone="violet" />
        <Stat label="Telegram delivered" value={stats?.telegramSent ?? 0} sub="lifetime" tone="aqua" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-line bg-ink-900/70 px-3 py-2">
        <Tabs
          active={status}
          onChange={setStatus}
          items={[
            { key: "ALL", label: "all", count: counts.all },
            { key: "OPEN", label: "open", count: counts.open },
            { key: "RESOLVED", label: "resolved", count: counts.resolved },
            { key: "EXPIRED", label: "expired" },
          ]}
        />
        <Tabs
          active={direction}
          onChange={setDirection}
          items={[
            { key: "ALL", label: "both sides" },
            { key: "LONG", label: "call / buy" },
            { key: "SHORT", label: "put / sell" },
          ]}
        />
        <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-fog">
          market clock {snapshot?.marketTime ?? "--:--"} · cycle #{snapshot?.cycle ?? 0}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Panel>
          <EmptyState
            title={loading ? "Loading the signal book…" : "No signal in this filter yet"}
            hint="The scanner needs a 5-10 minute burst with volume confirmation to fire. Leave the engine running — cards appear here automatically and a toast fires in the corner."
            action={
              <Link href="/" className="mt-1">
                <Btn variant="primary">back to live scanner</Btn>
              </Link>
            }
          />
        </Panel>
      ) : (
        <div className="space-y-3.5">
          {filtered.map((s) => (
            <SignalCard
              key={s.id}
              sig={s}
              expanded={expanded === s.id}
              onToggle={() => setExpanded(expanded === s.id ? null : s.id)}
              onSent={() => void load()}
            />
          ))}
        </div>
      )}
    </div>
  );
}
