import Link from "next/link";

const Step = ({
  n,
  title,
  children,
}: {
  n: string;
  title: string;
  children: React.ReactNode;
}) => (
  <div className="relative rounded-lg border border-line bg-ink-900/80 p-4 panel-sheen">
    <div className="flex items-center gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-amber-signal/45 bg-amber-signal/12 font-mono text-[12px] text-amber-signal">
        {n}
      </span>
      <h3 className="font-display text-[15px] font-600 tracking-wide text-chalk">{title}</h3>
    </div>
    <div className="mt-2.5 space-y-2 text-[12.5px] leading-relaxed text-fog">{children}</div>
  </div>
);

const Code = ({ children }: { children: React.ReactNode }) => (
  <pre className="overflow-auto rounded border border-line bg-ink-950/80 p-3 font-mono text-[11px] leading-relaxed text-long">
    {children}
  </pre>
);

export default function GuidePage() {
  return (
    <div className="space-y-4">
      <div>
        <div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-signal/85">Documentation</div>
        <h1 className="font-display text-[26px] font-700 leading-tight tracking-[0.02em] text-chalk">
          Deploy Guide — GitHub → Streamlit Cloud → Telegram
        </h1>
        <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-fog">
          Poora setup free hai: ek GitHub repo, ek Telegram bot aur Streamlit Community Cloud. Neeche diye gaye steps
          follow karo — 8 minute mein engine live ho jaayega aur khud signals scan, explain, push aur log karega.
        </p>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Step n="1" title="Telegram Bot banao (@BotFather)">
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              Telegram mein <code className="font-mono text-amber-signal">@BotFather</code> kholo aur{" "}
              <code className="font-mono text-amber-signal">/newbot</code> bhejo.
            </li>
            <li>Naam do (e.g. “AQME Signals”) aur unique username (e.g. aqme_signals_bot).</li>
            <li>
              BotFather jo <b>HTTP API token</b> dega use copy karo — format{" "}
              <code className="font-mono text-chalk">7123456789:AAHxxxx…</code>
            </li>
            <li>
              Chat ID nikalo: <code className="font-mono text-chalk">@userinfobot</code> ko message karo, ya bot ko
              group/channel mein add karke{" "}
              <code className="font-mono text-chalk">https://api.telegram.org/bot&lt;TOKEN&gt;/getUpdates</code> kholo
              aur <code className="font-mono text-chalk">chat.id</code> padh lo (channels: <code>-100…</code>).
            </li>
            <li>Channel use kar rahe ho to bot ko <b>admin</b> banana zaroori hai (post messages permission).</li>
          </ol>
        </Step>

        <Step n="2" title="GitHub repository banao aur code upload karo">
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              github.com → <b>New repository</b> → naam <code className="font-mono text-chalk">aqme-momentum-engine</code>{" "}
              → Public ya Private (dono chalega).
            </li>
            <li>
              “Streamlit Kit” page se saari files download karo: <code className="font-mono">app.py</code>,{" "}
              <code className="font-mono">aqme_engine.py</code>, <code className="font-mono">aqme_io.py</code>,{" "}
              <code className="font-mono">aqme_learner.py</code>, <code className="font-mono">requirements.txt</code>.
            </li>
            <li>Repo page par <b>Add file → Upload files</b> se drag-drop kar do (CLI ki zaroorat nahi).</li>
            <li>
              Dark theme chahiye to <code className="font-mono">streamlit_config.toml</code> ko{" "}
              <code className="font-mono text-chalk">.streamlit/config.toml</code> naam se upload karo.
            </li>
          </ol>
          <Code>{`git init && git add . && git commit -m "AQME engine"
git branch -M main
git remote add origin https://github.com/<you>/aqme-momentum-engine.git
git push -u origin main`}</Code>
        </Step>

        <Step n="3" title="GitHub token (auto-logger ke liye)">
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              GitHub → <b>Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new
              token</b>.
            </li>
            <li>Repository access: <b>Only select repositories</b> → apna AQME repo choose karo.</li>
            <li>
              Permissions → <b>Contents: Read and write</b> (bas yahi kaafi hai — admin scope mat do).
            </li>
            <li>Token copy karo (<code className="font-mono text-chalk">github_pat_…</code>) — sirf ek baar dikhta hai.</li>
            <li>
              App ke sidebar / Config page mein token + <code className="font-mono text-chalk">owner/repo</code> daalo →{" "}
              <b>Commit to GitHub now</b> dabao → <code className="font-mono text-amber-signal">signals_log.csv</code>{" "}
              repo mein ban jaayegi.
            </li>
          </ol>
        </Step>

        <Step n="4" title="Streamlit Community Cloud par 1-click deploy">
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              <a className="text-aqua underline" href="https://share.streamlit.io" target="_blank" rel="noreferrer">
                share.streamlit.io
              </a>{" "}
              → <b>Sign in with GitHub</b>.
            </li>
            <li>
              <b>New app</b> → repository select karo → branch <code className="font-mono">main</code> → main file{" "}
              <code className="font-mono">app.py</code> → <b>Deploy</b>.
            </li>
            <li>
              App khulne ke baad top-right menu (⋮) → <b>Settings → Secrets</b> mein neeche diya TOML paste karo.
            </li>
            <li>
              Save → sidebar ke fields automatically bhar jaayenge (code <code className="font-mono">os.getenv</code>{" "}
              se padhta hai).
            </li>
          </ol>
          <Code>{`TELEGRAM_BOT_TOKEN = "7123456789:AAHxxxx"
TELEGRAM_CHAT_ID   = "512345678"
GITHUB_TOKEN       = "github_pat_xxxx"
GITHUB_REPO        = "yourname/aqme-momentum-engine"
GITHUB_BRANCH      = "main"`}</Code>
        </Step>

        <Step n="5" title="Autonomy ON karo">
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              Sidebar → <b>Auto-scan loop</b> ON (30–60s interval) → scanner khud har bar check karega.
            </li>
            <li>
              <b>Auto-push new signals</b> ON + minimum score set karo → har high-probability signal seedha phone par.
            </li>
            <li>
              <b>Auto-commit signals_log.csv</b> ON → har N scan par GitHub mein commit, memory kabhi lost nahi hogi.
            </li>
            <li>
              Signals resolve hone par <b>self-learning</b> khud weights tune kar dega — “Self-Learning” tab mein drift
              dekho.
            </li>
          </ol>
        </Step>

        <Step n="6" title="Local run (bina cloud ke)">
          <Code>{`python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
streamlit run app.py
# browser: http://localhost:8501`}</Code>
          <p>
            Free alternatives: <b>GitHub Codespaces</b> (port 8501 forward), <b>Hugging Face Spaces</b> (Streamlit SDK)
            ya <b>Render/Railway</b> free tier.
          </p>
        </Step>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-long/35 bg-long/6 p-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-long">03-dec fix · indmoney daily vault</div>
          <h3 className="mt-1 font-display text-[15px] font-600 tracking-wide text-chalk">
            Indmoney secret code — roz ek baar, kahin upload nahi
          </h3>
          <div className="mt-2 space-y-2 text-[12.5px] leading-relaxed text-fog">
            <p>
              Ab code <b className="text-chalk">Streamlit secrets mein nahi jaata</b>. App kholte hi top card mein
              prompt dikhta hai: <i>“Aaj ka INDmoney secret code”</i> → paste karo → <b>Save for today</b>.
            </p>
            <p>
              Code <code className="font-mono text-chalk">st.session_state</code> + ek ephemeral local file{" "}
              <code className="font-mono text-chalk">.indmoney_token.json</code> (chmod 600, gitignored) mein rehta hai —
              sirf aaj ke liye. Midnight IST ke baad drop; agle din first open par dobara maanga jaata hai.
            </p>
            <p>
              Guarantee: code na GitHub commit hota hai, na <code className="font-mono">signals_log.csv</code> mein, na
              Telegram message mein, na logs mein. Repo mein <code className="font-mono">gitignore_sample</code> ko{" "}
              <code className="font-mono text-chalk">.gitignore</code> naam se save kar lo taaki galti se bhi commit na
              ho.
            </p>
          </div>
        </div>
        <div className="rounded-lg border border-long/35 bg-long/6 p-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-long">03-dec fix · crash + backtest</div>
          <h3 className="mt-1 font-display text-[15px] font-600 tracking-wide text-chalk">
            KeyError: ‘win_rate’ fixed · backtest hidden, learning on
          </h3>
          <div className="mt-2 space-y-2 text-[12.5px] leading-relaxed text-fog">
            <p>
              Crash tab aata tha jab yfinance/INDmoney feed empty lota tha: optimizer column-less DataFrame bana kar{" "}
              <code className="font-mono">sort_values(&quot;win_rate&quot;)</code> karta tha. Ab{" "}
              <code className="font-mono text-chalk">run_optimizer()</code> hamesha poore columns wala DataFrame deta
              hai (khali ho tab bhi), har fetch try/except mein hai, aur ek min-trades gate hai taaki 2 trade wali rule
              khud ko 100% WR na keh sake.
            </p>
            <p>
              Backtest tab UI se hata diya gaya hai — lekin optimizer <b className="text-chalk">headless</b> har ghante
              chalta hai: sirf &gt;65% historical win-rate wali formulas live signals fire kar sakti hain, aur unhi win
              rates se adaptive weights seed hote hain. UI mein sirf ek status line dikhti hai.
            </p>
            <p>
              Deploy update: <code className="font-mono text-chalk">public/deliverables/</code> ki chaar files
              (app.py, backtester.py, indmoney_vault.py, github_logger.py) + requirements.txt replace karo — Streamlit
              main-file path wahi rahega, koi reconfig nahi.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="rounded-lg border border-line bg-ink-900/80 p-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-amber-signal/85">pipeline</div>
          <h3 className="font-display text-[16px] font-600 tracking-wide text-chalk">End-to-end signal lifecycle</h3>
          <Code>{`[free data]            yfinance 1-min bars  +  NSE bhavcopy universe
      |
[module 01] detect     |chg5| >= 2%  OR  |chg10| >= 3%   AND   volume >= 2.4x avg20
      |
[module 02] explain    volume surge · VWAP posture · RSI zone · breadth · catalyst
                       hypothesis (results / block deal / accumulation / policy / FII)
      |
[module 03] push       Telegram alert: CALL-BUY or PUT-SELL + entry/target/stop + reason
      |
[module 04] resolve    after 15 market-minutes -> WIN / LOSS / SCRATCH
                       edge_f = mean(f|WIN) - mean(f|LOSS)
                       w_f   <- clamp(w_f + 0.42*edge_f) ; renormalise
      |
[module 05] persist    merge by id|symbol -> commit signals_log.csv to your GitHub repo`}</Code>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border border-line bg-ink-900/80 p-4">
            <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-amber-signal/85">faq</div>
            <div className="mt-2 space-y-2.5 text-[12.5px] leading-relaxed text-fog">
              <p>
                <b className="text-chalk">Kya yeh sach mein free hai?</b> Haan — Yahoo Finance intraday, NSE archives,
                Telegram Bot API, GitHub aur Streamlit Community Cloud, sab free tier par chalte hain. Koi paid API key
                nahi chahiye.
              </p>
              <p>
                <b className="text-chalk">Yahoo throttle kare to?</b> Engine calibrated simulation fallback par chala
                jaata hai (UI mein clearly labelled), phir next scan par live feed retry hota hai.
              </p>
              <p>
                <b className="text-chalk">Restart par memory?</b> Signals GitHub CSV mein aur weights{" "}
                <code className="font-mono">weights.json</code> + CSV ke <code className="font-mono">adaptive_weights</code>{" "}
                column mein persist hote hain — app dobara start hone par wahin se continue karti hai.
              </p>
              <p>
                <b className="text-chalk">Indmoney code kahan daalna hai?</b> Kahin “upload” nahi karna. App ke top
                card mein daily prompt aata hai — wahi ek baar daalo. Secrets mein IND_TOKEN rakhna ab zaroori nahi
                (rakhoge to sirf headless fallback ke roop mein use hoga, UI source label dikha dega).
              </p>
              <p>
                <b className="text-chalk">Kya yeh trading advice hai?</b> Nahi. Yeh educational research tooling hai;
                hypothesis engine price/volume footprint se reason infer karta hai, confirmed filing se nahi. Pehle
                paper-trade karo.
              </p>
            </div>
          </div>
          <div className="rounded-lg border border-line bg-ink-900/80 p-4">
            <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-amber-signal/85">next</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Link
                href="/python"
                className="rounded border border-amber-signal/50 bg-amber-signal/12 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-amber-signal"
              >
                open streamlit kit
              </Link>
              <Link
                href="/settings"
                className="rounded border border-line bg-ink-850 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-fog"
              >
                configure telegram + github
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
