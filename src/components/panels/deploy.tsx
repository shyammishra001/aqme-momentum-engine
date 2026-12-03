"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Chip, Kicker, Panel } from "@/components/ui";

const FILES = [
  { name: "app.py", blurb: "Streamlit UI — 4 tabs, secrets, INDmoney→yfinance fallback, live scanner" },
  { name: "backtester.py", blurb: "5-year rule backtester + 65% gate + equity curves" },
  { name: "github_logger.py", blurb: "PyGithub signals_log.csv commits, WIN/LOSS evaluator, adaptive weights" },
  { name: "requirements.txt", blurb: "Streamlit Cloud dependency list" },
  { name: "secrets.toml", blurb: "st.secrets template — GITHUB_TOKEN, GITHUB_REPO, IND_TOKEN" },
  { name: "README.md", blurb: "Local run + Streamlit Community Cloud deployment steps" },
];

const SECRETS_SNIPPET = `# .streamlit/secrets.toml
GITHUB_TOKEN = "ghp_..."          # repo scope
GITHUB_REPO  = "username/alphapulse-india"
GITHUB_BRANCH = "main"
SIGNALS_CSV_PATH = "signals_log.csv"
IND_TOKEN = ""                     # blank → yfinance / nsepython fallback
MIN_WIN_RATE = 0.65`;

export function DeployPanel() {
  const [active, setActive] = useState("app.py");
  const [code, setCode] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setErr(null);
    setCode("");
    fetch(`/deliverables/${active}`)
      .then((r) => {
        if (!r.ok) throw new Error(`404 · ${active}`);
        return r.text();
      })
      .then((t) => !cancelled && setCode(t))
      .catch((e) => !cancelled && setErr(String(e)));
    return () => {
      cancelled = true;
    };
  }, [active]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErr("Clipboard blocked — use the download button");
    }
  };

  const lines = code.split("\n");
  const current = FILES.find((f) => f.name === active);

  return (
    <div className="space-y-5">
      <div className="relative isolate overflow-hidden border border-edge">
        <Image
          src="/images/console.jpg"
          alt="Control panel"
          fill
          sizes="(max-width: 1200px) 100vw, 1100px"
          className="object-cover object-center opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/88 to-ink/30" />
        <div className="relative px-5 py-7 sm:px-8">
          <Kicker>05 — Source, secrets &amp; deploy</Kicker>
          <h2 className="mt-2 max-w-2xl font-display text-[34px] leading-[1.02] text-bone sm:text-[44px]">
            The Streamlit build,
            <span className="italic text-signal"> ready to push.</span>
          </h2>
          <p className="mt-3 max-w-xl text-[12.5px] leading-relaxed text-mute">
            Complete modular Python — <span className="font-mono text-bone">app.py</span>,{" "}
            <span className="font-mono text-bone">backtester.py</span>,{" "}
            <span className="font-mono text-bone">github_logger.py</span> — plus requirements and the
            <span className="font-mono text-bone"> secrets.toml</span> template. Copy, commit, deploy.
          </p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
        <div className="space-y-5">
          <Panel label="Deliverables">
            <ul className="divide-y divide-edge">
              {FILES.map((f) => (
                <li key={f.name}>
                  <button
                    onClick={() => setActive(f.name)}
                    className={`w-full px-4 py-3 text-left transition-colors ${
                      active === f.name ? "bg-signal/10" : "hover:bg-panel2/70"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 ${active === f.name ? "bg-signal" : "bg-edge2"}`}
                      />
                      <span
                        className={`font-mono text-[12.5px] ${active === f.name ? "text-signal" : "text-bone"}`}
                      >
                        {f.name}
                      </span>
                    </div>
                    <p className="mt-1 pl-3.5 text-[10.5px] leading-snug text-mute">{f.blurb}</p>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel label="Deploy in 4 steps">
            <ol className="space-y-2.5 px-4 py-3.5 text-[11.5px] leading-relaxed text-mute">
              {[
                "Push these files to a GitHub repo (keep .streamlit/secrets.toml out of git).",
                "share.streamlit.io → New app → branch main → main file app.py.",
                "App settings → Secrets → paste secrets.toml contents.",
                "Deploy. First signal auto-creates signals_log.csv in the repo.",
              ].map((t, i) => (
                <li key={t} className="flex gap-3">
                  <span className="tnum text-signal">0{i + 1}</span>
                  <span>{t}</span>
                </li>
              ))}
            </ol>
          </Panel>

          <Panel label="secrets.toml template">
            <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[10.5px] leading-relaxed text-aqua/90">
              {SECRETS_SNIPPET}
            </pre>
            <div className="flex flex-wrap gap-2 border-t border-edge px-4 py-3">
              <Chip tone="signal">no hardcoded secrets</Chip>
              <Chip tone="aqua">st.secrets + env fallback</Chip>
            </div>
          </Panel>
        </div>

        <Panel
          label={`${active} — ${current?.blurb ?? ""}`}
          right={
            <div className="flex items-center gap-2">
              <span className="tnum hidden text-[10px] uppercase tracking-[0.14em] text-mute sm:inline">
                {lines.length} lines
              </span>
              <button
                onClick={copy}
                className="border border-edge2 px-2.5 py-1 text-[10px] uppercase tracking-[0.14em] text-mute transition-colors hover:border-signal hover:text-signal"
              >
                {copied ? "copied ✓" : "copy"}
              </button>
              <a
                href={`/deliverables/${active}`}
                download
                className="border border-signal/60 px-2.5 py-1 text-[10px] uppercase tracking-[0.14em] text-signal transition-colors hover:bg-signal hover:text-ink"
              >
                download
              </a>
            </div>
          }
        >
          {err && (
            <div className="border-b border-down/40 bg-down/10 px-4 py-2 text-[11px] text-down">{err}</div>
          )}
          <div className="max-h-[70vh] overflow-auto bg-ink/70">
            <pre className="min-w-max px-0 py-3 font-mono text-[11.5px] leading-[1.65]">
              {lines.map((l, i) => (
                <div key={i} className="flex hover:bg-panel2/50">
                  <span className="tnum sticky left-0 w-12 shrink-0 select-none bg-ink/90 pr-3 text-right text-[10.5px] text-mute/50">
                    {i + 1}
                  </span>
                  <code className="whitespace-pre pr-6 text-bone/90">{l || " "}</code>
                </div>
              ))}
            </pre>
          </div>
        </Panel>
      </div>
    </div>
  );
}
