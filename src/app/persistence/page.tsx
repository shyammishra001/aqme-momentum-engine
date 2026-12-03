"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Badge, Btn, EmptyState, KeyValue, Panel, Stat } from "@/components/ui";
import { getJson, postJson } from "@/lib/client";

interface Commit {
  sha: string;
  short: string;
  message: string;
  date: string;
  url: string;
  author: string;
}

interface GithubState {
  ok: boolean;
  configured: boolean;
  repo?: string;
  branch?: string;
  path?: string;
  repoInfo?: { ok: boolean; name?: string; visibility?: string; error?: string };
  remoteRows?: number;
  remoteSha?: string | null;
  remotePreview?: string | null;
  commits?: Commit[];
  pending: number;
  localRows: number;
  autoCommit: boolean;
  commitEvery: number;
}

export default function PersistencePage() {
  const [state, setState] = useState<GithubState | null>(null);
  const [csv, setCsv] = useState<string>("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [gh, csvText] = await Promise.all([
        getJson<GithubState>("/api/github"),
        fetch("/api/github/csv", { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")),
      ]);
      setState(gh);
      setCsv(csvText);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [load]);

  const commitNow = async () => {
    setBusy(true);
    setNote(null);
    try {
      const res = await postJson<{ ok: boolean; message: string; commits?: Commit[] }>("/api/github");
      setNote(res.message);
      await load();
    } catch (err) {
      setNote(err instanceof Error ? err.message : "commit failed");
    } finally {
      setBusy(false);
    }
  };

  const csvRows = csv ? csv.trim().split("\n").length - 1 : 0;
  const head = csv ? csv.split("\n").slice(0, 1) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-signal/85">Module 05</div>
          <h1 className="font-display text-[26px] font-700 leading-tight tracking-[0.02em] text-chalk">
            GitHub Memory — signals_log.csv
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-fog">
            Every generated signal is serialised into <code className="font-mono text-amber-signal">signals_log.csv</code>{" "}
            and committed to your own GitHub repository. The engine never loses memory across restarts or Streamlit Cloud
            redeploys — and the CSV becomes your auditable, self-labelling dataset.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Btn variant="primary" size="md" loading={busy} onClick={() => void commitNow()}>
            commit to github now
          </Btn>
          <a href="/api/github/csv" download="signals_log.csv">
            <Btn size="md">download csv</Btn>
          </a>
        </div>
      </div>

      {note && (
        <div className="rounded border border-violet-sig/35 bg-violet-sig/8 px-3 py-2 text-[12px] leading-relaxed text-violet-sig">
          {note}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Rows in CSV" value={csvRows} sub="local database copy" tone="amber" />
        <Stat label="Rows on GitHub" value={state?.remoteRows ?? 0} sub={state?.configured ? `${state.repo}@${state.branch}` : "not configured"} tone="violet" />
        <Stat label="Pending commit" value={state?.pending ?? 0} sub="signals not yet synced" tone={(state?.pending ?? 0) > 0 ? "short" : "long"} />
        <Stat label="Auto-commit" value={state?.autoCommit ? "ON" : "OFF"} sub={`every ${state?.commitEvery ?? 6} cycles`} tone={state?.autoCommit ? "long" : "neutral"} />
        <Stat label="Repo access" value={state?.repoInfo?.ok ? state.repoInfo.visibility ?? "ok" : state?.configured ? "error" : "—"} sub={state?.repoInfo?.error ?? "fine-grained PAT"} tone={state?.repoInfo?.ok ? "aqua" : "neutral"} />
      </div>

      {!state?.configured && (
        <Panel kicker="setup required" title="Connect a GitHub repository for persistence">
          <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="text-[12.5px] leading-relaxed text-chalk/85">
                The engine commits through the GitHub REST API (contents endpoint) using a fine-grained personal access
                token. Nothing is stored on a third-party server — the CSV lives in your repository, next to{" "}
                <code className="font-mono text-amber-signal">app.py</code>.
              </p>
              <ol className="mt-3 space-y-1.5 text-[12px] leading-relaxed text-fog">
                <li>1. Create a repo, e.g. <code className="font-mono text-chalk">yourname/aqme-signals</code>.</li>
                <li>2. GitHub → Settings → Developer settings → Fine-grained tokens → Contents: Read &amp; Write on that repo.</li>
                <li>3. Paste the token + <code className="font-mono text-chalk">owner/repo</code> in Config &amp; Telegram.</li>
                <li>4. Press “commit to github now” — the file is created on the first push.</li>
              </ol>
              <div className="mt-3">
                <Link href="/settings">
                  <Btn variant="primary">open configuration</Btn>
                </Link>
              </div>
            </div>
            <div className="rounded border border-line bg-ink-850/60 p-3">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-fog">CSV schema ({head.length ? head[0].split(",").length : 34} columns)</div>
              <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-chalk/80">
                {head[0] ??
                  "id,created_at_ist,market_time,session_day,symbol,instrument,sector,instrument_type,direction,call,entry,target,stop_loss,horizon_min,risk_reward,change_5min_pct,change_10min_pct,volume_surge_x,vwap,rsi_14,rsi_zone,score,grade,catalyst_type,catalyst_label,catalyst_confidence,hypothesis,risk_note,status,outcome,outcome_pct,telegram_sent,github_commit,adaptive_weights"}
              </pre>
            </div>
          </div>
        </Panel>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Panel
          kicker="persisted dataset"
          title="signals_log.csv preview"
          right={
            <div className="flex items-center gap-2">
              <Badge tone={csvRows > 0 ? "long" : "neutral"}>{csvRows} rows</Badge>
              <a href="/api/github/csv" download="signals_log.csv">
                <Btn>download</Btn>
              </a>
            </div>
          }
          bodyClass="p-0"
        >
          {csvRows === 0 ? (
            <div className="p-4">
              <EmptyState title="No signals persisted yet" hint="Leave the scanner running — the first qualifying momentum burst is written to the CSV immediately." />
            </div>
          ) : (
            <pre className="max-h-[520px] overflow-auto p-3 font-mono text-[10.5px] leading-relaxed text-fog">
              {csv.split("\n").slice(0, 120).join("\n")}
              {csv.split("\n").length > 120 ? `\n… ${csv.split("\n").length - 120} more lines` : ""}
            </pre>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel kicker="commit history" title="GitHub audit trail" right={<Btn onClick={() => void load()}>refresh</Btn>} bodyClass="p-0">
            {(state?.commits ?? []).length === 0 ? (
              <div className="p-4">
                <EmptyState title="No commits yet" hint="Once you commit, every auto-sync appears here with its SHA and message." />
              </div>
            ) : (
              <div className="max-h-[300px] overflow-auto">
                {(state?.commits ?? []).map((c) => (
                  <a
                    key={c.sha}
                    href={c.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block border-b border-line-soft/70 px-3 py-2 transition-colors last:border-0 hover:bg-ink-850/70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="tnum font-mono text-[11px] text-violet-sig">{c.short}</span>
                      <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-fog">
                        {c.date ? new Date(c.date).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : ""}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11.5px] text-chalk/85">{c.message}</div>
                    <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-fog/70">by {c.author}</div>
                  </a>
                ))}
              </div>
            )}
          </Panel>

          <Panel kicker="sync contract" title="How persistence works">
            <KeyValue k="Target file" v={state?.path ?? "signals_log.csv"} />
            <KeyValue k="Branch" v={state?.branch ?? "main"} />
            <KeyValue k="Remote SHA" v={state?.remoteSha ? state.remoteSha.slice(0, 10) : "—"} />
            <KeyValue k="Merge strategy" v="union by id+symbol (no data loss)" tone="aqua" />
            <KeyValue k="Trigger" v={`auto every ${state?.commitEvery ?? 6} cycles + manual`} tone="amber" />
            <p className="mt-3 text-[11.5px] leading-relaxed text-fog">
              The engine reads the remote CSV first, merges the local rows by <code className="font-mono">id|symbol</code>{" "}
              so nothing is overwritten, then commits with a message that records the row count and current win rate. If
              GitHub is unreachable the rows stay queued in Postgres and are retried on the next cycle.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
