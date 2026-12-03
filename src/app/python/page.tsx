"use client";

import { useEffect, useState } from "react";
import { Badge, Btn, CopyBtn, Panel } from "@/components/ui";

interface FileMeta {
  url: string;
  filename: string;
  label: string;
  role: string;
  group: "deployed" | "kit";
}

const FILES: FileMeta[] = [
  {
    url: "/deliverables/app.py",
    filename: "app.py",
    label: "public/deliverables/app.py",
    role: "Your deployed AlphaPulse build (v2): KeyError crash fixed, INDmoney daily code vault, backtest hidden but still learning",
    group: "deployed",
  },
  {
    url: "/deliverables/backtester.py",
    filename: "backtester.py",
    label: "public/deliverables/backtester.py",
    role: "5-year rule optimizer — empty-feed safe (no more KeyError 'win_rate'), min-trades gate, headless-only usage",
    group: "deployed",
  },
  {
    url: "/deliverables/indmoney_vault.py",
    filename: "indmoney_vault.py",
    label: "public/deliverables/indmoney_vault.py",
    role: "Daily INDmoney code vault — asked once per day, expires midnight IST, never uploaded / committed / logged",
    group: "deployed",
  },
  {
    url: "/deliverables/github_logger.py",
    filename: "github_logger.py",
    label: "public/deliverables/github_logger.py",
    role: "signals_log.csv GitHub logger + adaptive weights; the IND code never enters the CSV or commit messages",
    group: "deployed",
  },
  {
    url: "/deliverables/requirements.txt",
    filename: "requirements.txt",
    label: "public/deliverables/requirements.txt",
    role: "streamlit · pandas · numpy · yfinance · requests · plotly · feedparser",
    group: "deployed",
  },
  {
    url: "/deliverables/gitignore_sample",
    filename: "gitignore_sample",
    label: "public/deliverables/gitignore_sample",
    role: "Rename to .gitignore in your repo so .indmoney_token.json can never be committed by mistake",
    group: "deployed",
  },
  {
    url: "/python/app.py",
    filename: "app.py",
    label: "public/python/app.py",
    role: "Modular AQME engine UI (scanner · research · Telegram · learning · GitHub memory)",
    group: "kit",
  },
  {
    url: "/python/aqme_engine.py",
    filename: "aqme_engine.py",
    label: "public/python/aqme_engine.py",
    role: "Universe · free live data · VWAP/RSI/ATR · momentum detection · root-cause research · adaptive scoring",
    group: "kit",
  },
  {
    url: "/python/aqme_io.py",
    filename: "aqme_io.py",
    label: "public/python/aqme_io.py",
    role: "Telegram push (Bot API) + GitHub CSV auto-logger (PyGithub with REST fallback)",
    group: "kit",
  },
  {
    url: "/python/aqme_learner.py",
    filename: "aqme_learner.py",
    label: "public/python/aqme_learner.py",
    role: "Outcome resolution · adaptive weight tuning · performance statistics · log persistence",
    group: "kit",
  },
  {
    url: "/python/README.md",
    filename: "README.md",
    label: "public/python/README.md",
    role: "Architecture, install, Telegram + GitHub setup, Streamlit Cloud deploy, CSV schema",
    group: "kit",
  },
  {
    url: "/python/streamlit_config.toml",
    filename: "streamlit_config.toml",
    label: "public/python/streamlit_config.toml",
    role: "Save as .streamlit/config.toml for the dark quant-terminal theme",
    group: "kit",
  },
];

const QUICKSTART = `git clone https://github.com/<you>/aqme-momentum-engine.git
cd aqme-momentum-engine
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
streamlit run app.py`;

const DEPLOY = `# 1. GitHub repo mein public/deliverables/* files upload karo (purani versions replace)
#    + gitignore_sample ko root par .gitignore naam se save karo
# 2. Streamlit Cloud -> app settings -> main file path wahi rakho:
#    public/deliverables/app.py   (koi reconfig zaroori nahi)
# 3. App khulte hi top card mein AAJ KA INDMONEY CODE ek baar daalo -> Save for today
# 4. Secrets mein sirf GITHUB_TOKEN + GITHUB_REPO chahiye (IND code secret NAHI hai)
# 5. Sidebar: Auto behaviour on -> engine khud scan, push, commit, learn karega`;

export default function PythonKitPage() {
  const [active, setActive] = useState<FileMeta>(FILES[0]);
  const [content, setContent] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(active.url, { cache: "no-store" })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((text) => {
        if (!cancelled) setContent(text);
      })
      .catch(() => {
        if (!cancelled) setContent("// file unavailable");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active]);

  const lines = content ? content.split("\n").length : 0;
  const bytes = content ? new Blob([content]).size : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-signal/85">Deliverables</div>
          <h1 className="font-display text-[26px] font-700 leading-tight tracking-[0.02em] text-chalk">
            Streamlit / Python Kit — fixed 03-Dec build
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-fog">
            <span className="text-chalk">deployed</span> group = aapke Streamlit Cloud wale build ka crash-fixed
            replacement (same path <code className="font-mono text-amber-signal">public/deliverables/</code>, koi
            reconfig nahi). <span className="text-chalk">kit</span> group = modular AQME engine. Indmoney code ab
            secrets mein nahi jaata — app roz first open par ek baar maangta hai aur midnight IST par drop kar deta
            hai.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href="/AQME-streamlit-bundle.zip" download>
            <Btn variant="primary" size="md">
              download full bundle (.zip)
            </Btn>
          </a>
          <a href={active.url} download={active.filename}>
            <Btn size="md">download {active.filename}</Btn>
          </a>
        </div>
      </div>

      <div className="rounded border border-long/35 bg-long/8 px-3 py-2.5 text-[12px] leading-relaxed text-long">
        <b>03-Dec fixes:</b> (1) <code className="font-mono">KeyError: 'win_rate'</code> — optimizer ab khali feed par
        column-less DataFrame nahi banata, har fetch try/except mein hai; (2) INDmoney secret code ke liye{" "}
        <b>daily vault</b> — din mein ek baar, sirf memory + ephemeral local file, kahin upload nahi; (3) backtest tab
        hata diya — optimizer headless chalta hai aur sirf gate + adaptive weights tune karta hai.
      </div>

      <div className="grid gap-4 xl:grid-cols-[300px_1fr]">
        <div className="space-y-4">
          <Panel kicker="file tree" title="repo paths" bodyClass="p-0">
            <div className="divide-y divide-line-soft/70">
              {FILES.map((f) => (
                <button
                  key={f.url}
                  onClick={() => setActive(f)}
                  className={`block w-full px-3 py-2.5 text-left transition-colors ${
                    active.url === f.url ? "bg-amber-signal/10" : "hover:bg-ink-850/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono text-[11.5px] ${active.url === f.url ? "text-amber-signal" : "text-chalk"}`}>
                      {f.label}
                    </span>
                    <Badge tone={f.group === "deployed" ? "long" : "neutral"}>{f.group}</Badge>
                  </div>
                  <span className="mt-0.5 block text-[10.5px] leading-snug text-fog">{f.role}</span>
                </button>
              ))}
            </div>
          </Panel>

          <Panel kicker="run locally" title="Quickstart">
            <pre className="overflow-auto rounded bg-ink-950/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-long">
              {QUICKSTART}
            </pre>
            <div className="mt-2 flex gap-2">
              <CopyBtn text={QUICKSTART} label="copy commands" />
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel
            kicker={active.group}
            title={active.label}
            right={
              <div className="flex items-center gap-2">
                <Badge tone="neutral">{lines} lines</Badge>
                <Badge tone="neutral">{(bytes / 1024).toFixed(1)} KB</Badge>
                <CopyBtn text={content} label="copy file" />
                <a href={active.url} download={active.filename}>
                  <Btn>download</Btn>
                </a>
              </div>
            }
            bodyClass="p-0"
          >
            <div className="max-h-[620px] overflow-auto">
              {loading ? (
                <div className="p-6 font-mono text-[11px] text-fog">loading {active.filename}…</div>
              ) : (
                <pre className="p-3 font-mono text-[11px] leading-[1.55] text-chalk/85">
                  {content.split("\n").map((line, i) => (
                    <div key={i} className="flex gap-3">
                      <span className="w-8 shrink-0 select-none text-right text-fog/40">{i + 1}</span>
                      <span className="whitespace-pre-wrap break-words">{line || " "}</span>
                    </div>
                  ))}
                </pre>
              )}
            </div>
          </Panel>

          <Panel kicker="deploy" title="Update your Streamlit Cloud app (2 minute)">
            <pre className="overflow-auto rounded bg-ink-950/70 p-3 font-mono text-[11px] leading-relaxed text-aqua">
              {DEPLOY}
            </pre>
            <div className="mt-2 flex flex-wrap gap-2">
              <CopyBtn text={DEPLOY} label="copy deploy notes" />
              <a href="/guide">
                <Btn variant="primary">open full step-by-step guide</Btn>
              </a>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
