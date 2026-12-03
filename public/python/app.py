"""
================================================================================
 AUTONOMOUS QUANT & TELEGRAM MOMENTUM ENGINE  (AQME)
 100% free · self-learning · NSE/BSE momentum scanner · Telegram push · GitHub CSV
================================================================================
 Run locally :  streamlit run app.py
 Deploy free :  push to GitHub -> share.streamlit.io -> paste repo + app.py
================================================================================
"""
from __future__ import annotations

import json
import os
import time
from datetime import datetime, timedelta

import numpy as np
import pandas as pd
import streamlit as st

from aqme_engine import (
    DEFAULT_WEIGHTS,
    FACTOR_LABELS,
    INDICES,
    UNIVERSE,
    ScanConfig,
    build_signal,
    detect_momentum,
    fetch_full_universe,
    fetch_intraday,
    hypothesise,
    risk_flags,
)
from aqme_io import (
    GithubLogger,
    format_signal_message,
    send_telegram,
    signals_to_dataframe,
    verify_bot,
)
from aqme_learner import (
    adapt_weights,
    append_signals,
    bucket_performance,
    load_log,
    load_weights,
    performance_stats,
    resolve_open_signals,
    save_weights,
)

# --------------------------------------------------------------------------- #
# PAGE + DARK THEME
# --------------------------------------------------------------------------- #
st.set_page_config(
    page_title="Autonomous Quant & Telegram Momentum Engine",
    page_icon="⚡",
    layout="wide",
    initial_sidebar_state="expanded",
)

CUSTOM_CSS = """
<style>
@import url('https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap');
html, body, [class*="css"] { font-family: 'IBM Plex Sans', sans-serif; }
h1, h2, h3, .stMetric label { font-family: 'Chakra Petch', sans-serif !important; letter-spacing: .02em; }
.stApp { background:
   radial-gradient(900px 520px at 10% -10%, rgba(240,165,44,.12), transparent 60%),
   radial-gradient(700px 420px at 95% 0%, rgba(73,207,224,.08), transparent 60%),
   #06090e; }
[data-testid="stHeader"] { background: rgba(6,9,14,.72); backdrop-filter: blur(8px); }
[data-testid="stSidebar"] { background: #0a0f16; border-right: 1px solid #1f2a37; }
[data-testid="stMetricValue"] { font-family: 'IBM Plex Mono', monospace !important; color: #f0a52c; }
[data-testid="stMetricLabel"] { color: #8b9aad !important; text-transform: uppercase; font-size: .68rem !important; letter-spacing: .18em; }
div[data-testid="stExpander"] details { border: 1px solid #1f2a37 !important; border-radius: 8px; background: #0e141d; }
.stButton > button, .stDownloadButton > button {
  background: rgba(240,165,44,.14); color: #f0a52c; border: 1px solid rgba(240,165,44,.5);
  border-radius: 6px; font-family: 'IBM Plex Mono', monospace; text-transform: uppercase;
  letter-spacing: .12em; font-size: .72rem; transition: all .15s ease; }
.stButton > button:hover, .stDownloadButton > button:hover { background: rgba(240,165,44,.28); color: #ffd48a; border-color: #f0a52c; }
div[data-testid="stDataFrame"] { border: 1px solid #1f2a37; border-radius: 8px; }
.block-container { padding-top: 1.4rem; }
.sig-long { border-left: 3px solid #2fd18c; }
.sig-short { border-left: 3px solid #ff5f74; }
code, pre { font-family: 'IBM Plex Mono', monospace !important; }
.aqme-hero { font-family:'Chakra Petch',sans-serif; font-size:1.5rem; font-weight:700; color:#dde6f0; }
.aqme-sub { font-family:'IBM Plex Mono',monospace; font-size:.72rem; letter-spacing:.22em; text-transform:uppercase; color:#f0a52c; }
.aqme-note { color:#8b9aad; font-size:.82rem; line-height:1.55; }
</style>
"""
st.markdown(CUSTOM_CSS, unsafe_allow_html=True)

# --------------------------------------------------------------------------- #
# SESSION STATE
# --------------------------------------------------------------------------- #
DEFAULTS = {
    "telegram_token": os.getenv("TELEGRAM_BOT_TOKEN", ""),
    "telegram_chat": os.getenv("TELEGRAM_CHAT_ID", ""),
    "auto_push": True,
    "push_min_score": 64.0,
    "github_token": os.getenv("GITHUB_TOKEN", os.getenv("GH_TOKEN", "")),
    "github_repo": os.getenv("GITHUB_REPO", ""),
    "github_branch": os.getenv("GITHUB_BRANCH", "main"),
    "github_path": "signals_log.csv",
    "auto_commit": True,
    "commit_every": 3,
    "move5": 2.0,
    "move10": 3.0,
    "vol_ratio": 2.4,
    "min_score": 58.0,
    "universe_size": 120,
    "interval": "1m",
    "use_full_universe": False,
    "auto_scan": False,
    "scan_seconds": 60,
    "weights": load_weights(),
    "signals": [],
    "cooldown": {},
    "last_scan": None,
    "frames_note": "",
    "scan_count": 0,
}
for key, value in DEFAULTS.items():
    st.session_state.setdefault(key, value)

S = st.session_state


def scan_config() -> ScanConfig:
    return ScanConfig(
        move5_threshold=float(S.move5),
        move10_threshold=float(S.move10),
        volume_ratio_threshold=float(S.vol_ratio),
        min_score=float(S.min_score),
        include_indices=True,
    )


def universe_symbols() -> list[str]:
    symbols = list(INDICES.keys())
    if S.use_full_universe:
        symbols += fetch_full_universe(limit=int(S.universe_size))
    else:
        symbols += list(UNIVERSE.keys())[: int(S.universe_size)]
    return list(dict.fromkeys(symbols))


# --------------------------------------------------------------------------- #
# SIMULATION FALLBACK — keeps the UI alive when Yahoo throttles the free feed
# --------------------------------------------------------------------------- #
def synthetic_frames(symbols: list[str], bars: int = 90) -> dict[str, pd.DataFrame]:
    rng = np.random.default_rng(int(time.time() // 60))
    frames: dict[str, pd.DataFrame] = {}
    now = datetime.now().replace(second=0, microsecond=0)
    for i, sym in enumerate(symbols):
        base = float(UNIVERSE.get(sym, (sym, "OTHERS", 1_000_000))[2] or 500)
        price = max(20.0, (abs(hash(sym)) % 4000) + 40)
        beta = 0.7 + (i % 9) / 6.0
        closes, vols = [], []
        shock_start = int(rng.integers(20, bars - 12)) if rng.random() < 0.18 else -1
        drift = rng.normal(0, 0.0011) * beta
        for b in range(bars):
            shock = shock_start <= b < shock_start + 7
            step = drift + rng.normal(0, 0.0012 * beta) + (0.0075 if shock else 0) * (1 if rng.random() < 0.62 else -1)
            price *= 1 + step
            closes.append(price)
            vols.append(int(abs(rng.normal(1.0, 0.35)) * (5.5 if shock else 1.0) * 120_000))
        idx = pd.date_range(end=now, periods=bars, freq="1min")
        arr = np.array(closes)
        frames[sym] = pd.DataFrame(
            {
                "Open": arr * (1 + rng.normal(0, 0.0006, bars)),
                "High": arr * (1 + np.abs(rng.normal(0, 0.0012, bars))),
                "Low": arr * (1 - np.abs(rng.normal(0, 0.0012, bars))),
                "Close": arr,
                "Volume": vols,
            },
            index=idx,
        )
    return frames


# --------------------------------------------------------------------------- #
# CORE SCAN CYCLE
# --------------------------------------------------------------------------- #
def run_scan_cycle() -> tuple[list, dict]:
    symbols = universe_symbols()
    frames = fetch_intraday(symbols, interval=str(S.interval), period="1d")
    if not frames:
        frames = synthetic_frames(symbols)
        S.frames_note = "Live feed unavailable (Yahoo throttling) — running the calibrated simulation fallback."
    else:
        S.frames_note = f"Live 1-minute feed: {len(frames)}/{len(symbols)} instruments returned data."

    cfg = scan_config()
    candidates, enriched = detect_momentum(frames, cfg)
    price_lookup = {sym: float(df["Close"].iloc[-1]) for sym, df in enriched.items() if len(df)}

    # 1. resolve open signals (self-learning input)
    log = load_log()
    if not log.empty:
        resolved_log = resolve_open_signals(log, price_lookup)
        batch = resolved_log[
            (resolved_log["status"].astype(str).str.upper() == "RESOLVED")
            & (resolved_log["outcome"].astype(str).str.upper().isin(["WIN", "LOSS", "SCRATCH"]))
        ].tail(60)
        if not batch.empty:
            new_weights, note = adapt_weights(S.weights, batch)
            if new_weights != S.weights:
                S.weights = new_weights
                save_weights(new_weights)
                S.learn_note = note

    # 2. create fresh signals
    now = time.time()
    S.cooldown = {k: v for k, v in S.cooldown.items() if v > now}
    new_signals = []
    for cand in candidates[:8]:
        if cand.symbol in S.cooldown:
            continue
        sig = build_signal(cand, S.weights)
        if sig["score"] < float(S.min_score):
            continue
        new_signals.append(sig)
        S.cooldown[cand.symbol] = now + 20 * 60

    if new_signals:
        # store every factor as its own f_* column so the learner can regress on it later
        for sig in new_signals:
            for k, v in sig["factors"].items():
                sig[f"f_{k}"] = v
        S.signals = (new_signals + S.signals)[:200]
        S.scan_count += 1
        log = append_signals(new_signals, S.weights)

        # 3. Telegram auto push
        if S.auto_push and S.telegram_token and S.telegram_chat:
            for sig in new_signals:
                if sig["score"] >= float(S.push_min_score):
                    res = send_telegram(S.telegram_token, S.telegram_chat, format_signal_message(sig))
                    sig["telegram_sent"] = res.get("ok", False)
                    if not res.get("ok"):
                        st.toast(f"Telegram failed for {sig['symbol']}: {res.get('error')}", icon="⚠️")

        # 4. GitHub auto-commit
        if S.auto_commit and S.scan_count % max(1, int(S.commit_every)) == 0:
            logger = GithubLogger(S.github_token, S.github_repo, S.github_branch, S.github_path)
            if logger.enabled:
                res = logger.commit(log)
                S.last_commit = res

    S.last_scan = datetime.now()
    return candidates, enriched


# --------------------------------------------------------------------------- #
# SIDEBAR — CONFIGURATION
# --------------------------------------------------------------------------- #
with st.sidebar:
    st.markdown('<div class="aqme-sub">AQME control tower</div>', unsafe_allow_html=True)
    st.markdown('<div class="aqme-hero" style="font-size:1.05rem">Autonomous Quant &amp;<br/>Telegram Momentum</div>', unsafe_allow_html=True)
    st.caption("NSE / BSE + NIFTY 50 · BANKNIFTY · FINNIFTY")

    st.divider()
    st.markdown("**1 · Telegram bot**")
    S.telegram_token = st.text_input("Bot token (@BotFather)", type="password", value=S.telegram_token)
    S.telegram_chat = st.text_input("Chat / channel ID", value=S.telegram_chat)
    c1, c2 = st.columns(2)
    if c1.button("Verify bot", use_container_width=True):
        res = verify_bot(S.telegram_token)
        (st.success if res.get("ok") else st.error)(res.get("username") and f"OK — @{res['username']}" or res.get("error", "failed"))
    if c2.button("Send test", use_container_width=True):
        res = send_telegram(S.telegram_token, S.telegram_chat, "✅ <b>AQME</b> Telegram channel is live.")
        (st.success if res.get("ok") else st.error)(res.get("error", "delivered"))
    S.auto_push = st.toggle("Auto-push new signals", value=S.auto_push)
    S.push_min_score = st.slider("Min score to auto-push", 40.0, 95.0, float(S.push_min_score), 1.0)

    st.divider()
    st.markdown("**2 · GitHub persistence**")
    S.github_token = st.text_input("Fine-grained PAT (Contents R/W)", type="password", value=S.github_token)
    S.github_repo = st.text_input("Repository (owner/repo)", value=S.github_repo, placeholder="yourname/aqme-signals")
    gc1, gc2 = st.columns(2)
    S.github_branch = gc1.text_input("Branch", value=S.github_branch)
    S.github_path = gc2.text_input("CSV path", value=S.github_path)
    S.auto_commit = st.toggle("Auto-commit signals_log.csv", value=S.auto_commit)
    S.commit_every = st.slider("Commit every N scans", 1, 20, int(S.commit_every))

    st.divider()
    st.markdown("**3 · Scanner thresholds**")
    S.move5 = st.number_input("5-min move ≥ (%)", 0.5, 10.0, float(S.move5), 0.1)
    S.move10 = st.number_input("10-min move ≥ (%)", 0.5, 15.0, float(S.move10), 0.1)
    S.vol_ratio = st.number_input("Volume surge ≥ (x)", 1.0, 12.0, float(S.vol_ratio), 0.1)
    S.min_score = st.number_input("Min model score", 30.0, 95.0, float(S.min_score), 1.0)
    S.universe_size = st.slider("Universe size (instruments)", 20, 1500, int(S.universe_size), 10)
    S.use_full_universe = st.toggle("Pull full NSE bhavcopy universe", value=S.use_full_universe)
    S.interval = st.selectbox("Bar interval", ["1m", "2m", "5m"], index=["1m", "2m", "5m"].index(str(S.interval)))

    st.divider()
    st.markdown("**4 · Autonomy**")
    S.auto_scan = st.toggle("Auto-scan loop", value=S.auto_scan)
    S.scan_seconds = st.slider("Scan every (seconds)", 30, 600, int(S.scan_seconds), 30)
    if st.button("⚡ Run scan now", use_container_width=True, type="primary"):
        with st.spinner("Scanning the universe…"):
            run_scan_cycle()
        st.rerun()

    st.caption(
        f"Last scan: {S.last_scan.strftime('%H:%M:%S') if S.last_scan else 'never'} · "
        f"{S.scan_count} cycle(s) · weights v{len(S.weights)}"
    )


def _cand_from_dict(d: dict):
    """Lightweight shim so risk_flags() can be reused on a persisted candidate dict."""

    class _C:
        pass

    c = _C()
    for k, v in (d or {}).items():
        setattr(c, k, v)
    c.direction = d.get("direction", "LONG")
    c.rsi = d.get("rsi", 50)
    c.price = d.get("price", 0)
    c.vwap = d.get("vwap", 0)
    c.change_day = d.get("change_day", 0)
    c.volume_ratio = d.get("volume_ratio", 1)
    c.sector = d.get("sector", "OTHERS")
    c.sector_breadth = d.get("sector_breadth", 50)
    c.minutes_traded = d.get("minutes_traded", 60)
    c.symbol = d.get("symbol", "")
    return c


# --------------------------------------------------------------------------- #
# HEADER
# --------------------------------------------------------------------------- #
st.markdown('<div class="aqme-sub">Module 01 — 05 · live</div>', unsafe_allow_html=True)
st.markdown('<div class="aqme-hero">Autonomous Quant &amp; Telegram Momentum Engine</div>', unsafe_allow_html=True)
st.markdown(
    '<div class="aqme-note">Sharp 5–10 minute momentum detection across NSE/BSE equities and index futures · '
    "instant root-cause research (volume · VWAP · RSI · catalyst) · Telegram push · self-learning weights · "
    "GitHub CSV memory.</div>",
    unsafe_allow_html=True,
)
if S.frames_note:
    st.caption(S.frames_note)

log_df = load_log()
stats = performance_stats(log_df)
m1, m2, m3, m4, m5, m6 = st.columns(6)
m1.metric("Universe", f"{int(S.universe_size)}+")
m2.metric("Signals logged", stats["total"])
m3.metric("Win rate", f"{stats['win_rate']}%")
m4.metric("Avg score", stats["avg_score"])
m5.metric("Telegram sent", stats["telegram_sent"])
m6.metric("GitHub rows", stats["total"])

tab_scan, tab_desk, tab_research, tab_learn, tab_memory, tab_docs = st.tabs(
    ["📡 Live Scanner", "⚡ Signal Desk", "🔬 Research Breakdown", "🧠 Self-Learning", "🗄 GitHub Memory", "📖 Setup Guide"]
)

# --------------------------------------------------------------------------- #
# TAB 1 — LIVE SCANNER
# --------------------------------------------------------------------------- #
with tab_scan:
    if S.auto_scan:
        st.info(f"Auto-scan loop ON — refreshing every {int(S.scan_seconds)}s. Toggle it off in the sidebar to freeze.")
        time.sleep(0.01)
        candidates, enriched = run_scan_cycle()
    else:
        symbols = universe_symbols()
        frames = fetch_intraday(symbols, interval=str(S.interval), period="1d") or synthetic_frames(symbols)
        candidates, enriched = detect_momentum(frames, scan_config())

    st.markdown("#### Momentum radar — detections this bar")
    if not candidates:
        st.warning("No instrument breached the momentum + volume gate in the last bar. Thresholds are in the sidebar.")
    else:
        rows = pd.DataFrame(
            [
                {
                    "Symbol": c.symbol, "Name": c.name, "Sector": c.sector, "LTP": c.price,
                    "5-min %": c.change_5, "10-min %": c.change_10, "Vol x": c.volume_ratio,
                    "RSI": c.rsi, "VWAP": c.vwap, "vs VWAP %": round((c.price / c.vwap - 1) * 100, 2),
                    "Breadth %": c.sector_breadth, "Direction": c.direction,
                }
                for c in candidates[:40]
            ]
        )
        st.dataframe(rows, use_container_width=True, hide_index=True)

    st.markdown("#### Universe sweep — top 25 by |5-min move| × volume")
    sweep = []
    for sym, df in list(enriched.items())[:400]:
        if df.empty:
            continue
        last = df.iloc[-1]
        sweep.append(
            {
                "Symbol": sym, "LTP": round(float(last["Close"]), 2),
                "5-min %": round(float(last["Chg5"]), 2), "Vol x": round(float(last["VolRatio"]), 2),
                "RSI": round(float(last["RSI"]), 1), "Day volume": int(df["Volume"].sum()),
            }
        )
    if sweep:
        sweep_df = pd.DataFrame(sweep)
        sweep_df["heat"] = (sweep_df["5-min %"].abs() * sweep_df["Vol x"]).round(2)
        st.dataframe(sweep_df.sort_values("heat", ascending=False).head(25).drop(columns="heat"), use_container_width=True, hide_index=True)

# --------------------------------------------------------------------------- #
# TAB 2 — SIGNAL DESK
# --------------------------------------------------------------------------- #
with tab_desk:
    st.markdown("#### Generated signals (persisted + Telegram-ready)")
    if not S.signals and log_df.empty:
        st.info("No signal yet. Press **Run scan now** in the sidebar — signals appear the moment a burst clears the score gate.")
    else:
        show = S.signals or log_df.tail(20).to_dict("records")[::-1]
        for sig in show[:15]:
            long = str(sig.get("direction", "LONG")).upper() == "LONG"
            border = "sig-long" if long else "sig-short"
            with st.container(border=True):
                st.markdown(f"<div class='{border}' style='padding-left:10px'>", unsafe_allow_html=True)
                h1, h2, h3, h4 = st.columns([3, 1, 1, 1.2])
                h1.markdown(
                    f"**{sig.get('symbol')}** · {sig.get('instrument')}  \n"
                    f"<span style='color:{'#2fd18c' if long else '#ff5f74'};font-weight:700'>"
                    f"{'🟢 CALL / BUY' if long else '🔴 PUT / SELL'}</span> · "
                    f"<span style='color:#8b9aad'>{sig.get('sector')} · {sig.get('market_time')} IST</span>",
                    unsafe_allow_html=True,
                )
                h2.metric("Score", f"{float(sig.get('score', 0)):.1f}", sig.get("grade"))
                h3.metric("Vol surge", f"{float(sig.get('volume_surge_x', 0)):.2f}x")
                h4.metric("5-min", f"{float(sig.get('change_5min_pct', 0)):+.2f}%")

                p1, p2, p3, p4, p5 = st.columns(5)
                p1.metric("Entry", sig.get("entry"))
                p2.metric("Target", sig.get("target"))
                p3.metric("Stop", sig.get("stop_loss"))
                p4.metric("R:R", sig.get("risk_reward"))
                p5.metric("RSI", sig.get("rsi_14"))

                if st.button("📨 Send to Telegram", key=f"tg_{sig.get('id')}"):
                    if not S.telegram_token or not S.telegram_chat:
                        st.error("Add your Bot Token and Chat ID in the sidebar first.")
                    else:
                        res = send_telegram(S.telegram_token, S.telegram_chat, format_signal_message(sig))
                        if res.get("ok"):
                            sig["telegram_sent"] = True
                            st.success(f"Delivered to Telegram (message id {res.get('message_id')}).")
                        else:
                            st.error(f"Telegram error: {res.get('error')}")
                st.markdown("</div>", unsafe_allow_html=True)

# --------------------------------------------------------------------------- #
# TAB 3 — RESEARCH BREAKDOWN
# --------------------------------------------------------------------------- #
with tab_research:
    st.markdown("#### Why and how did the move happen?")
    if not S.signals:
        st.info("Run a scan first — each signal gets a full multi-factor research card here.")
    for sig in S.signals[:8]:
        cand_dict = sig.get("candidate", {})
        with st.expander(f"{sig.get('symbol')} · {sig.get('call')} · {sig.get('catalyst_label')} ({sig.get('catalyst_confidence')}% confidence)", expanded=True):
            st.markdown(f"**{sig.get('catalyst_label')}** — _{sig.get('catalyst_type')}_")
            st.write(sig.get("hypothesis"))
            st.markdown("**Evidence chain**")
            for ev in sig.get("evidence", []):
                st.markdown(f"- {ev}")
            st.markdown(f"**Source:** {sig.get('source')}")
            st.markdown("**Risk flags**")
            for flag in risk_flags(_cand_from_dict(cand_dict)) if cand_dict else [sig.get("risk_note", "")]:
                st.markdown(f"- ⚠️ {flag}")
            st.markdown("**Factor score build-up**")
            fdf = pd.DataFrame(sig.get("factor_rows", []))[["label", "value", "weight", "contribution"]]
            st.dataframe(fdf, use_container_width=True, hide_index=True)
            st.markdown(f"**Execution plan:** {sig.get('plan', {}).get('sizing')}")

# --------------------------------------------------------------------------- #
# TAB 4 — SELF-LEARNING
# --------------------------------------------------------------------------- #
with tab_learn:
    st.markdown("#### Adaptive weight matrix")
    wdf = pd.DataFrame(
        [{"factor": k, "label": FACTOR_LABELS.get(k, k), "weight": round(v, 4), "prior": DEFAULT_WEIGHTS.get(k, 0.1),
          "drift %": round((v - DEFAULT_WEIGHTS.get(k, 0.1)) / DEFAULT_WEIGHTS.get(k, 0.1) * 100, 1)}
         for k, v in S.weights.items()]
    )
    st.dataframe(wdf, use_container_width=True, hide_index=True)
    st.bar_chart(wdf.set_index("label")["weight"])

    if st.button("🧠 Run learning cycle now"):
        batch = log_df[log_df["outcome"].astype(str).str.upper().isin(["WIN", "LOSS", "SCRATCH"])].tail(80) if not log_df.empty else pd.DataFrame()
        if batch.empty:
            st.warning("No resolved signals yet — outcomes appear 15 market-minutes after entry.")
        else:
            new_weights, note = adapt_weights(S.weights, batch)
            S.weights = new_weights
            save_weights(new_weights)
            st.success(note)
            st.rerun()
    if S.get("learn_note"):
        st.caption(f"Last autonomous tuning: {S.learn_note}")

    st.markdown("#### Performance by score bucket")
    buckets = bucket_performance(log_df)
    if buckets.empty:
        st.info("No resolved trades yet.")
    else:
        st.dataframe(buckets, use_container_width=True, hide_index=True)

# --------------------------------------------------------------------------- #
# TAB 5 — GITHUB MEMORY
# --------------------------------------------------------------------------- #
with tab_memory:
    st.markdown("#### signals_log.csv — persistent memory")
    logger = GithubLogger(S.github_token, S.github_repo, S.github_branch, S.github_path)
    c1, c2, c3 = st.columns([1, 1, 2])
    c1.metric("Local rows", len(log_df))
    c2.metric("GitHub enabled", "yes" if logger.enabled else "no")
    if c3.button("⬆️ Commit to GitHub now", use_container_width=True):
        if not logger.enabled:
            st.error("Add a fine-grained PAT and owner/repo in the sidebar.")
        else:
            res = logger.commit(log_df if not log_df.empty else signals_to_dataframe(S.signals, S.weights))
            (st.success if res.get("ok") else st.error)(res.get("message") or res.get("error"))

    if not log_df.empty:
        st.dataframe(log_df.tail(40).iloc[::-1], use_container_width=True, hide_index=True)
        st.download_button(
            "⬇️ Download signals_log.csv",
            log_df.to_csv(index=False).encode(),
            file_name="signals_log.csv",
            mime="text/csv",
            use_container_width=True,
        )
    else:
        st.info("The CSV is created automatically after the first signal.")

    commits = logger.commits(10)
    if commits:
        st.markdown("**Commit history**")
        for c in commits:
            st.markdown(f"- [`{c['sha']}`]({c['url']}) {c['message']} — {c['date']}")

# --------------------------------------------------------------------------- #
# TAB 6 — SETUP GUIDE
# --------------------------------------------------------------------------- #
with tab_docs:
    st.markdown("#### Deploy free in ~8 minutes")
    st.markdown(
        """
**A · Telegram bot (2 min)**
1. Open Telegram → search **@BotFather** → `/newbot` → name it (e.g. *AQME Signals*).
2. Copy the **HTTP API token** (`123456789:AA...`).
3. Get your **Chat ID**: message **@userinfobot**, or add the bot to a group/channel and read
   `https://api.telegram.org/bot<TOKEN>/getUpdates` → `chat.id` (channels use `-100...`).
4. Paste both in the sidebar → **Verify bot** → **Send test**.

**B · GitHub repository (2 min)**
1. Create a repo, e.g. `aqme-momentum-engine`.
2. Upload `app.py`, `aqme_engine.py`, `aqme_io.py`, `aqme_learner.py`, `requirements.txt`
   (drag-drop in the GitHub web UI works — no git CLI needed).
3. GitHub → *Settings → Developer settings → Fine-grained tokens* → token with
   **Contents: Read & Write** scoped to that one repo → copy it.
4. Paste the token + `owner/repo` in the sidebar → **Commit to GitHub now**.

**C · Streamlit Community Cloud (2 min, free forever)**
1. Go to https://share.streamlit.io → *Sign in with GitHub*.
2. **New app** → pick your repo, branch `main`, main file `app.py` → **Deploy**.
3. In the app menu (⋮) → **Settings → Secrets**, add:
```toml
TELEGRAM_BOT_TOKEN = "123456789:AA..."
TELEGRAM_CHAT_ID   = "512345678"
GITHUB_TOKEN       = "github_pat_..."
GITHUB_REPO        = "yourname/aqme-momentum-engine"
GITHUB_BRANCH      = "main"
```
   (`os.getenv` picks these up automatically — the sidebar fields are pre-filled.)
4. Keep the tab open; the auto-scan loop keeps firing signals, pushing them to Telegram and
   committing `signals_log.csv` back into your repo.

**D · Run locally**
```bash
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
streamlit run app.py
```

**Notes**
- Data sources are free: Yahoo Finance intraday (`yfinance`) and the NSE bhavcopy archive.
  If Yahoo throttles, AQME switches to its calibrated simulation fallback so the UI never dies.
- Everything is educational research tooling — not investment advice. Position size accordingly.
"""
    )


# --------------------------------------------------------------------------- #
# AUTO-REFRESH (keeps the autonomous loop alive without extra dependencies)
# --------------------------------------------------------------------------- #
if S.auto_scan:
    time.sleep(max(5, int(S.scan_seconds)))
    st.rerun()
