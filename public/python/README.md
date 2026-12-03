# ⚡ Autonomous Quant & Telegram Momentum Engine (AQME)

**100% free · self-learning · Streamlit · GitHub-hosted**

A production-shaped intraday momentum engine for the Indian stock market. It scans NSE/BSE
equities plus **NIFTY 50, BANKNIFTY and FINNIFTY** for sharp **5–10 minute** moves
(+3% to +8% impulses or sudden volume breakouts), explains *why* the move happened,
pushes the signal to **Telegram** in one click (or automatically), grades its own outcomes and
**re-tunes its factor weights**, then commits every signal to **`signals_log.csv` inside your
own GitHub repository** so nothing is ever lost on restart.

---

## 1 · Modules

| # | Module | File | What it does |
|---|--------|------|--------------|
| 01 | Multi-asset live scanner | `aqme_engine.py` | Pulls free 1-minute bars (Yahoo Finance) or the full NSE bhavcopy universe, computes VWAP / RSI / ATR / volume-surge, detects momentum bursts |
| 02 | Expert research analyst | `aqme_engine.py` | Volume surge multiple, VWAP & RSI posture, sector breadth, catalyst hypothesis (results, block/bulk deal, institutional accumulation, policy, FII flow…), evidence chain + risk flags |
| 03 | Telegram instant push | `aqme_io.py` | Bot-token + chat-id config, per-signal **Send to Telegram** button and a background auto-trigger. Payload = direction (CALL/BUY or PUT/SELL) + entry + target + stop + reason |
| 04 | Autonomous self-learning | `aqme_learner.py` | Resolves every signal against target/stop after 15 market-minutes, computes per-factor edge and re-weights the model (`w ← clamp(w + lr·edge)`), persists weights |
| 05 | GitHub CSV persistence | `aqme_io.py` | `GithubLogger` merges the remote `signals_log.csv` with local rows (union by `id|symbol`) and commits via PyGithub (REST fallback) |

`app.py` is the Streamlit UI + orchestrator that wires all five modules together.

---

## 2 · Local install

```bash
git clone https://github.com/<you>/aqme-momentum-engine.git
cd aqme-momentum-engine
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
streamlit run app.py
```

Optional dark theme: create `.streamlit/config.toml` from `streamlit_config.toml`.

---

## 3 · Telegram bot setup (2 minutes, free)

1. Open Telegram → search **@BotFather** → send `/newbot` → choose a name and username.
2. Copy the **HTTP API token**, e.g. `7123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`.
3. Get your **Chat ID**:
   - private chat → message **@userinfobot**, or
   - add the bot to a **group/channel**, send any message, then open
     `https://api.telegram.org/bot<TOKEN>/getUpdates` and read `result[].message.chat.id`
     (channels look like `-1001234567890`; the bot must be an **admin** with “post messages”).
4. In the AQME sidebar paste the token + chat ID → **Verify bot** → **Send test**.

---

## 4 · GitHub repository + auto-logger (2 minutes)

1. Create a repo (e.g. `aqme-momentum-engine`).
2. Upload `app.py`, `aqme_engine.py`, `aqme_io.py`, `aqme_learner.py`, `requirements.txt`
   (the GitHub web UI supports drag-and-drop — no CLI needed).
3. GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens**
   → *Generate new token* → repository access: **only this repo** →
   permissions: **Contents → Read and write**.
4. In the AQME sidebar paste the token and `owner/repo`, set branch (`main`) and path
   (`signals_log.csv`) → press **Commit to GitHub now**.
5. Turn on **Auto-commit** — the engine then commits every N scans by itself.

### `signals_log.csv` schema

```
id, created_at_ist, market_time, session_day, symbol, instrument, sector, instrument_type,
direction, call, entry, target, stop_loss, horizon_min, risk_reward, change_5min_pct,
change_10min_pct, volume_surge_x, vwap, rsi_14, rsi_zone, score, grade, catalyst_type,
catalyst_label, catalyst_confidence, hypothesis, risk_note, status, outcome, outcome_pct,
telegram_sent, github_commit, adaptive_weights
```

`adaptive_weights` stores the exact model state that produced the signal — that is what makes
the learning loop reproducible across restarts.

---

## 5 · Deploy free on Streamlit Community Cloud (1-click)

1. Push the repo to GitHub (step 4).
2. Go to <https://share.streamlit.io> → **Sign in with GitHub**.
3. **New app** → repository `yourname/aqme-momentum-engine`, branch `main`,
   main file path `app.py` → **Deploy**.
4. When the app loads, open the menu (⋮) → **Settings → Secrets** and paste:

```toml
TELEGRAM_BOT_TOKEN = "7123456789:AAHxxxx"
TELEGRAM_CHAT_ID   = "512345678"
GITHUB_TOKEN       = "github_pat_xxxx"
GITHUB_REPO        = "yourname/aqme-momentum-engine"
GITHUB_BRANCH      = "main"
```

5. Save → the sidebar fields pre-fill automatically from `os.getenv`.
6. Enable **Auto-scan loop** and **Auto-push** — the cloud app keeps scanning, alerting and
   committing while you sleep. (Streamlit Cloud sleeps idle apps; the loop wakes on visit.)

### Other free hosting options

- **GitHub Codespaces** → `streamlit run app.py` → forward port 8501.
- **Hugging Face Spaces** (Streamlit SDK) → same repo, same secrets panel.
- **Render / Railway free tier** → Dockerfile with `CMD streamlit run app.py --server.port $PORT`.

---

## 6 · How the self-learning loop closes

```
detect  →  explain  →  push  →  resolve (15 min later)  →  re-weight  →  commit
```

1. **Detect** — 5-min ≥ 2% *or* 10-min ≥ 3% displacement **and** ≥ 2.4× volume vs the
   20-minute average.
2. **Explain** — eight factors are normalised to 0-1: momentum, volume, VWAP alignment, RSI
   quality, catalyst strength, breadth, micro-trend (EMA20) and liquidity/circuit headroom.
   `score = 100 · Σ(wᵢfᵢ) / Σwᵢ`, graded A+ / A / B+ / B / C.
3. **Push** — Telegram alert with direction, target, stop, reason and evidence.
4. **Resolve** — after the 15-minute horizon the trade is marked to target/stop →
   `WIN`, `LOSS` or `SCRATCH`.
5. **Re-weight** — `edge_f = mean(f | winners) − mean(f | losers)`,
   `w_f ← clamp(w_f + 0.42 · edge_f, 0.025, 0.42)`, then renormalise. Weights are saved to
   `weights.json` *and* embedded in the CSV, so the brain survives redeploys.
6. **Commit** — the merged CSV goes back to GitHub; the commit message records row count and
   live win rate.

---

## 7 · Data sources (all free, no API key)

| Source | Use |
|--------|-----|
| `yfinance` (Yahoo Finance) | 1/2/5-minute intraday OHLCV for NSE symbols (`SYM.NS`) and indices (`^NSEI`, `^NSEBANK`, `^CNXFIN`) |
| NSE archives bhavcopy | optional full-market universe (thousands of symbols) |
| Telegram Bot API | push notifications |
| GitHub Contents API | `signals_log.csv` persistence |

If Yahoo throttles the request, AQME falls back to a clearly-labelled calibrated simulation so
the dashboard never breaks — flip it off by retrying the scan.

---

## 8 · Disclaimer

This project is **educational research tooling**. Nothing here is investment advice, a
recommendation or a solicitation. Intraday momentum strategies can and do lose money; the
hypothesis engine reasons from price/volume footprints, not from confirmed filings.
Always paper-trade first and size positions so a full stop-out is survivable.
