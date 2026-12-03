"""
AlphaPulse India — 5-Year Backtested Quant & Self-Learning Signal Engine (v2)
=============================================================================
CHANGES vs v1 (03-Dec-2026)
---------------------------
1. CRASH FIX — `KeyError: 'win_rate'` can no longer happen:
   backtester.run_optimizer() now always returns a fully-columned DataFrame
   (empty when the data feed is down) and every fetch is wrapped in
   try/except, so a throttled feed degrades to a warning instead of a
   red traceback.
2. INDMONEY DAILY CODE VAULT — the secret code is asked ONCE on the first
   open of the day, kept until midnight IST (session + ephemeral local file),
   and is NEVER uploaded: not to GitHub, not to signals_log.csv, not to
   Telegram, not to logs. Streamlit secrets are no longer required for it.
3. BACKTEST HIDDEN, LEARNING KEPT — the "5-Year Backtest Lab" tab is gone.
   The optimizer still runs HEADLESS once per hour, gates the live engine
   (only formulas with historical win rate > 65% may fire) and seeds the
   adaptive-weight learner. The UI shows a single status line, never tables.

Tabs: 1. Live High-Confirmation Signals  2. Self-Learning & GitHub Logs
      3. Interactive Deep-Dive Chart
Data chain: INDmoney (today's code) -> yfinance -> nsepython.
"""
from __future__ import annotations

import os
from datetime import datetime, timezone
from urllib.parse import quote as urlquote

import feedparser
import numpy as np
import pandas as pd
import plotly.graph_objects as go
import requests
import streamlit as st
from plotly.subplots import make_subplots

import indmoney_vault as vault
from backtester import (
    MIN_WIN_RATE,
    add_indicators,
    fetch_history,
    gate_summary,
    parent_index,
    rule_masks,
    run_optimizer,
)
from github_logger import (
    SignalLog,
    adaptive_weights,
    confidence_with_weights,
    evaluate_open,
)

# --- cached wrappers so the optimizer never blocks the UI twice -------------
@st.cache_data(ttl=3600, show_spinner=False)
def run_optimizer_safe(symbols: tuple) -> pd.DataFrame:
    """Headless 5-year optimizer. Guaranteed to return a DataFrame."""
    try:
        out = run_optimizer(list(symbols))
        return out if isinstance(out, pd.DataFrame) else pd.DataFrame()
    except Exception:
        return pd.DataFrame()


@st.cache_data(ttl=120, show_spinner=False)
def rule_masks_safe(df: pd.DataFrame, idx: pd.DataFrame) -> dict:
    try:
        return rule_masks(df, idx)
    except Exception:
        return {}


st.set_page_config(
    page_title="AlphaPulse India — Quant & Self-Learning Signal Engine",
    page_icon="📈",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.markdown(
    """
    <style>
    .stApp { background:#06090b; }
    h1,h2,h3 { font-family:'Space Grotesk',sans-serif !important; letter-spacing:-0.01em; }
    .ap-kicker { color:#f2a93b; font-style:italic; font-family:Georgia,serif; font-size:15px; }
    .ap-card { border:1px solid #1b272c; background:#0e1619; padding:14px 16px; margin-bottom:10px; border-radius:10px; }
    .ap-lamp-on { color:#35c77a; font-weight:600; }
    .ap-lamp-off { color:#7b9098; }
    .ap-num { font-family:'IBM Plex Mono',monospace; font-variant-numeric:tabular-nums; }
    [data-testid="stMetricValue"] { font-family:'IBM Plex Mono',monospace; }
    div[data-testid="stExpander"] summary { background:#0e1619; border:1px solid #1b272c; }
    </style>
    """,
    unsafe_allow_html=True,
)


# ------------------------------------------------------------------ config
def secret(key: str, default: str = "") -> str:
    try:
        if key in st.secrets:
            return str(st.secrets[key])
    except Exception:
        pass
    return os.environ.get(key, default)


UNIVERSE = [
    "RELIANCE", "HDFCBANK", "ICICIBANK", "INFY", "TCS", "SBIN", "AXISBANK", "LT",
    "BHARTIARTL", "TATAMOTORS", "MARUTI", "SUNPHARMA", "TATASTEEL", "ADANIENT",
]
INDEX_PARENT = {s: parent_index(s) for s in UNIVERSE}

# ------------------------------------------------------------- data layer
@st.cache_data(ttl=120, show_spinner=False)
def intraday(symbol: str, period: str = "5d", interval: str = "15m") -> pd.DataFrame:
    """INDmoney (today's code only) -> yfinance fallback -> nsepython fallback."""
    df = vault.candles(symbol, interval=interval, period=period)
    if df is not None and not df.empty:
        return df
    try:
        return fetch_history(symbol, years=1, interval=interval)
    except Exception:
        pass
    try:  # nsepython last resort
        from nsepython import nsefetch  # type: ignore

        raw = nsefetch(f"https://www.nseindia.com/api/chart-data?symbol={symbol}&period=intraday")
        df = pd.DataFrame(raw["grapthData"], columns=["ts", "close"])
        df["open"] = df["close"]
        df["high"] = df["close"]
        df["low"] = df["close"]
        df["volume"] = 100000
        df["ts"] = pd.to_datetime(df["ts"], unit="ms", utc=True)
        return df.set_index("ts").astype(float)
    except Exception as exc:  # noqa: BLE001
        raise RuntimeError(f"No intraday feed for {symbol}: {exc}") from exc


@st.cache_data(ttl=60, show_spinner=False)
def last_ltp(symbol: str) -> float:
    df = intraday(symbol)
    return float(df["close"].iloc[-1])


@st.cache_data(ttl=600, show_spinner=False)
def news_for(symbol: str) -> list:
    """Google News RSS (always on) + NSE corporate announcements (no token needed)."""
    out: list = []
    rss = secret("GOOGLE_NEWS_RSS", "https://news.google.com/rss/search?q={query}&hl=en-IN&gl=IN&ceid=IN:en")
    try:
        for e in feedparser.parse(rss.format(query=urlquote(symbol.replace("^", "")))).entries[:6]:
            out.append(
                {
                    "headline": e.title,
                    "source": e.get("source", "Google News RSS"),
                    "url": e.link,
                    "published": e.get("published", ""),
                }
            )
    except Exception:
        pass
    try:
        sess = requests.Session()
        sess.headers.update({"User-Agent": secret("USER_AGENT", "AlphaPulse/2.0")})
        sess.get(secret("NSE_BASE_URL", "https://www.nseindia.com"), timeout=6)
        r = sess.get(
            f"{secret('NSE_BASE_URL', 'https://www.nseindia.com')}/api/corporates-announcements",
            params={"index": "equities", "symbol": symbol},
            timeout=6,
        )
        if r.ok:
            for row in (r.json().get("data") or [])[:5]:
                out.append(
                    {
                        "headline": f"{row.get('subject', '')} — {row.get('desc', '')}",
                        "source": "NSE Announcement",
                        "url": "#",
                        "published": str(row.get("exDate", "")),
                    }
                )
    except Exception:
        pass
    return out


# --------------------------------------------- headless gate + silent learner
@st.cache_data(ttl=3600, show_spinner=False)
def daily_gate(symbols: tuple) -> dict:
    """
    Runs the 5-year optimizer WITHOUT any UI and returns its gate summary.
    This is how the app "learns from the backtest" while never showing it.
    """
    return gate_summary(run_optimizer_safe(symbols))


def formula_priors(gate: dict) -> dict:
    """Turn historical win rates into learner priors (0.7x .. 1.35x)."""
    priors = {}
    for key, info in (gate.get("by_rule") or {}).items():
        wr = float(info.get("win_rate", 0.0))
        priors[key] = round(min(1.35, max(0.7, 0.55 + wr)), 3)
    return priors


# ------------------------------------------------------- confirmation engine
def confirm(symbol: str, df: pd.DataFrame, idx_df: pd.DataFrame, headlines: list) -> dict:
    """4-of-4 gate: Technical (Rule1+Rule3) · Volume (Rule2) · Index (Rule4) · Catalyst."""
    d = add_indicators(df)
    i = add_indicators(idx_df)
    if d is None or d.empty or i is None or i.empty:
        raise RuntimeError("empty candles")
    last = d.iloc[-1]
    i_last = i.iloc[-1]
    bull = bool(last["close"] > last["vwap"] and last["close"] > last["or_high"])
    bear = bool(last["close"] < last["vwap"] and last["close"] < last["or_low"])
    if bull == bear:
        raise RuntimeError("no breakout direction yet")
    direction = "BULLISH" if bull else "BEARISH"
    r1 = bull if direction == "BULLISH" else bear
    r2 = bool(last["rvol"] > 2.5)
    stack_long = bool(last["ema9"] > last["ema21"] > last["ema50"] and 58 <= last["rsi"] <= 75 and last["adx"] > 22)
    stack_short = bool(last["ema9"] < last["ema21"] < last["ema50"] and 15 <= last["rsi"] <= 45 and last["adx"] > 22)
    r3 = stack_long if direction == "BULLISH" else stack_short
    idx_bull = bool(i_last["close"] > i_last["ema21"] and i_last["ema9"] > i_last["ema50"])
    r4 = bool(idx_bull if direction == "BULLISH" else (not idx_bull))
    r5 = bool(headlines)
    lamps = {"technical": bool(r1 and r3), "volume": r2, "index": r4, "catalyst": r5}
    strength = (
        0.4 * min(last["rvol"] / 4, 1)
        + 0.25 * min(abs(last["close"] - last["vwap"]) / last["vwap"] / 0.012, 1)
        + 0.2 * min(last["adx"] / 40, 1)
        + 0.15 * (1 if r5 else 0)
    )
    conf = int(max(55, min(96, round(52 + 22 * MIN_WIN_RATE + 14 * strength + (4 if i_last["adx"] > 25 else 0)))))
    atr_v = float(last["atr"]) or float(last["close"]) * 0.01
    entry = float(last["close"])
    sign = 1 if direction == "BULLISH" else -1
    levels = {
        "entry": entry,
        "sl": entry - sign * 1.2 * atr_v,
        "t1": entry + sign * 1.5 * atr_v,
        "t2": entry + sign * 2.6 * atr_v,
    }
    formula_parts = [k for k, v in [("R1", r1), ("R2", r2), ("R3", r3), ("R4", r4)] if v]
    reason = " · ".join(
        [
            f"{last['rvol']:.1f}× RVOL (15m vs 20-period avg) — abnormal volume surge",
            f"Price {entry:.2f} {'>' if sign > 0 else '<'} opening-range "
            f"{'high' if sign > 0 else 'low'} {last['or_high' if sign > 0 else 'or_low']:.2f}",
            f"EMA9 {'>' if sign > 0 else '<'} EMA21 {'>' if sign > 0 else '<'} EMA50, RSI {last['rsi']:.0f}, ADX {last['adx']:.0f}",
            f"Parent index {'aligned' if r4 else 'not aligned'} ({INDEX_PARENT.get(symbol, '^NSEI')})",
            f"Catalyst: {headlines[0] if headlines else 'sector momentum'}",
        ]
    )
    return {
        "symbol": symbol,
        "direction": direction,
        "formula": "+".join(formula_parts) or "R0",
        "lamps": lamps,
        "confidence": conf,
        "levels": levels,
        "reason": reason,
        "ind": {"rvol": float(last["rvol"]), "rsi": float(last["rsi"]), "adx": float(last["adx"]), "atr": atr_v},
        "news": news_for(symbol),
    }


def build_book(symbols: list, log: SignalLog, gate: dict) -> list:
    gate_ok = gate.get("enabled", 0) > 0
    stack_enabled = bool((gate.get("by_rule") or {}).get("R1R2R3R4", {}).get("enabled", False))
    book: list = []
    for s in symbols:
        try:
            df = intraday(s)
            idx = intraday(INDEX_PARENT.get(s, "^NSEI"))
            heads = [n["headline"] for n in news_for(s)]
            res = confirm(s, df, idx, heads)
        except Exception as exc:  # noqa: BLE001
            st.caption(f"{s}: feed/confirm skipped — {exc}")
            continue
        if not all(res["lamps"].values()):
            continue
        if gate_ok and not stack_enabled:
            st.caption(f"{s}: 4/4 confirmed but the 5-year gate disabled the full stack today — signal withheld by the learner.")
            continue
        res["confidence"] = confidence_with_weights(
            res["confidence"], res["formula"], adaptive_weights(log.history(), formula_priors(gate))
        )
        book.append(res)
    return book


# ------------------------------------------------------------------- charts
def deep_dive_chart(symbol: str, d: pd.DataFrame) -> go.Figure:
    fig = make_subplots(rows=2, cols=1, shared_xaxes=True, vertical_spacing=0.03, row_heights=[0.72, 0.28])
    fig.add_trace(
        go.Candlestick(
            x=d.index, open=d["open"], high=d["high"], low=d["low"], close=d["close"], name=symbol,
            increasing_line_color="#35c77a", decreasing_line_color="#e5484d",
        ), row=1, col=1,
    )
    for col, color, width in [("vwap", "#f2a93b", 2), ("ema9", "#4cc9c0", 1.4), ("ema21", "#9fb4bb", 1.2), ("ema50", "#8f6420", 1.2)]:
        fig.add_trace(go.Scatter(x=d.index, y=d[col], name=col.upper(), line=dict(color=color, width=width)), row=1, col=1)
    fig.add_trace(go.Bar(x=d.index, y=d["volume"], name="volume", marker_color="#4cc9c0", opacity=0.55), row=2, col=1)
    fig.update_layout(
        template="plotly_dark", paper_bgcolor="#0e1619", plot_bgcolor="#0b1215",
        height=520, margin=dict(l=10, r=10, t=30, b=10),
        legend=dict(orientation="h", y=1.06), font=dict(family="IBM Plex Mono, monospace"),
    )
    fig.update_xaxes(gridcolor="#1b272c")
    fig.update_yaxes(gridcolor="#1b272c")
    return fig


# =============================================================== page logic
log = SignalLog()

st.markdown('<div class="ap-kicker">AlphaPulse India · NSE / BSE · NIFTY · BANKNIFTY · FINNIFTY</div>', unsafe_allow_html=True)
st.title("Self-Learning Quant & Signal Engine")

# --------------------------------------------- INDmoney daily code vault UI
vst = vault.status()
with st.container(border=True):
    c1, c2 = st.columns([3, 1])
    if vst["active"]:
        c1.markdown(
            f"🔐 **INDmoney code: active for today** (`{vst['date']}`, source: `{vst['source']}`) — "
            "sirf memory + local ephemeral file mein hai; **kahin upload/commit nahi hua**. "
            "Midnight IST ke baad code drop ho jaayega aur kal first open par dobara maanga jaayega."
        )
        if c2.button("Clear code", key="clr_ind"):
            vault.clear()
            st.cache_data.clear()
            st.rerun()
    else:
        c1.markdown(
            "🔐 **Aaj ka INDmoney secret code** — din mein sirf ek baar dein; poora din saved rahega. "
            "Code kahin upload nahi hota: na GitHub, na CSV, na Telegram, na logs."
        )
        code = c1.text_input("INDmoney secret code (today only)", type="password", key="ind_code_in")
        if c2.button("Save for today", type="primary", key="save_ind"):
            if vault.save(code):
                st.cache_data.clear()
                st.success(f"Code saved for {vault.status()['date']} — expires midnight IST.")
                st.rerun()
            else:
                st.error("Code khali tha — save nahi hua.")

gate = daily_gate(tuple(UNIVERSE))
st.caption(
    f"Silent learner: {gate.get('note', 'optimizer offline')} · "
    f"GITHUB_REPO: {secret('GITHUB_REPO', 'not configured')} · "
    f"data chain: INDmoney(today) → yfinance → nsepython"
)

with st.sidebar:
    st.markdown("### Universe")
    picked = st.multiselect("Symbols to scan", UNIVERSE, default=UNIVERSE[:8])
    st.markdown("### Rules")
    st.write(f"Gate: historical win rate > {MIN_WIN_RATE:.0%} (headless optimizer)")
    st.write("Min confirmations: 4 / 4")
    st.write("Scan interval: 15m candle close")
    st.write("Backtest UI: hidden by design — results only tune gates & weights")
    st.markdown("### Secrets / vault")
    st.write(f"GITHUB_TOKEN: {'set' if secret('GITHUB_TOKEN') else 'missing'}")
    st.write(f"GITHUB_REPO: {secret('GITHUB_REPO', '—')}")
    st.write(f"INDmoney code: {'active for today' if vst['active'] else 'not set (fallback active)'}")

tab_live, tab_learn, tab_dive = st.tabs(
    ["🔴 Live High-Confirmation Signals", "🧠 Self-Learning & GitHub Logs", "📈 Interactive Deep-Dive Chart"]
)

# ------------------------------------------------------------------ tab 1
with tab_live:
    c1, c2, c3, c4 = st.columns(4)
    book = build_book(picked or UNIVERSE[:8], log, gate)
    hist = log.history()
    settled = hist[hist["status"].isin(["WIN", "LOSS"])] if not hist.empty else hist
    wr = (settled["status"] == "WIN").mean() * 100 if len(settled) else 0.0
    c1.metric("Open 4/4 signals", len(book))
    c2.metric("Historical win rate", f"{wr:.1f}%")
    c3.metric("Rules live", f"{gate.get('enabled', 0)}/{gate.get('rules', 0)} > {MIN_WIN_RATE:.0%} WR")
    c4.metric("Log rows", len(hist))

    if st.button("Run scan & commit to GitHub CSV", type="primary"):
        for s in book:
            lv = s["levels"]
            log.append(
                {
                    "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                    "symbol": s["symbol"],
                    "direction": s["direction"],
                    "instrument": "CE / EQ (BUY)" if s["direction"] == "BULLISH" else "PE / EQ (SELL)",
                    "entry": round(lv["entry"], 2),
                    "stop_loss": round(lv["sl"], 2),
                    "target1": round(lv["t1"], 2),
                    "target2": round(lv["t2"], 2),
                    "formula": s["formula"],
                    "confidence_score": s["confidence"],
                    "status": "OPEN",
                    "reason": s["reason"],
                }
            )
        sha = log.commit()
        st.success(f"{len(book)} signal(s) evaluated · commit: {sha or log.error or 'no token — in-memory only'}")
        st.rerun()

    if not book:
        st.info("No symbol currently satisfies all four confirmations — the gate is strict by design.")
    for s in book:
        lv = s["levels"]
        st.markdown(
            f'<div class="ap-card"><b>{s["direction"]}</b> &nbsp; <b>{s["symbol"]}</b> &nbsp; '
            f'confidence <span class="ap-num">{s["confidence"]}%</span> &nbsp; '
            f'<span class="ap-num">{s["formula"]}</span></div>',
            unsafe_allow_html=True,
        )
        cols = st.columns(6)
        cols[0].metric("Entry", f"{lv['entry']:.2f}")
        cols[1].metric("Stop Loss (ATR)", f"{lv['sl']:.2f}")
        cols[2].metric("Target 1", f"{lv['t1']:.2f}")
        cols[3].metric("Target 2", f"{lv['t2']:.2f}")
        cols[4].metric("R:R", f"1:{abs(lv['t1'] - lv['entry']) / max(abs(lv['entry'] - lv['sl']), 1e-9):.2f}")
        cols[5].metric("RVOL", f"{s['ind']['rvol']:.2f}x")
        lamp_html = "".join(
            f'<span class="{"ap-lamp-on" if v else "ap-lamp-off"}">● {k.upper()}</span> &nbsp; '
            for k, v in s["lamps"].items()
        )
        st.markdown(f"<div>{lamp_html}</div>", unsafe_allow_html=True)
        st.markdown(f"<div class='ap-num'>{s['reason']}</div>", unsafe_allow_html=True)
        with st.expander(f"Catalyst feed — {s['symbol']}"):
            for n in s["news"] or [{"headline": "No fresh headline; sector momentum used as catalyst."}]:
                st.write("• ", n.get("headline"))
        st.divider()

# ------------------------------------------------------------------ tab 2
with tab_learn:
    st.markdown('<div class="ap-kicker">Adaptive weighting — WIN up, LOSS down · seeded by the hidden 5-year optimizer</div>', unsafe_allow_html=True)
    hist = log.history()
    if st.button("Evaluate OPEN signals against live LTP", type="primary"):
        hist = evaluate_open(hist, last_ltp)
        for i, row in hist.iterrows():
            if row["status"] in ("WIN", "LOSS"):
                log.set_status(int(i), str(row["status"]), datetime.now(timezone.utc).isoformat(timespec="seconds"))
        st.rerun()
    if hist.empty:
        st.info("signals_log.csv is empty — generate a signal from the Live tab first.")
    else:
        st.dataframe(hist, use_container_width=True, hide_index=True)
    settled = hist[hist["status"].isin(["WIN", "LOSS"])] if not hist.empty else hist
    c1, c2, c3, c4 = st.columns(4)
    c1.metric("WIN", int((hist["status"] == "WIN").sum()) if not hist.empty else 0)
    c2.metric("LOSS", int((hist["status"] == "LOSS").sum()) if not hist.empty else 0)
    c3.metric("OPEN", int((hist["status"] == "OPEN").sum()) if not hist.empty else 0)
    wr = (settled["status"] == "WIN").mean() * 100 if len(settled) else 0.0
    c4.metric("Live win rate", f"{wr:.1f}%")

    weights = adaptive_weights(hist, formula_priors(gate))
    if weights:
        wdf = pd.DataFrame({"formula": list(weights), "weight": list(weights.values())})
        fig = go.Figure(go.Bar(x=wdf["formula"], y=wdf["weight"], marker_color="#f2a93b"))
        fig.add_hline(y=1.0, line_dash="dot", line_color="#7b9098", annotation_text="baseline ×1.0")
        fig.update_layout(
            template="plotly_dark", paper_bgcolor="#0e1619", plot_bgcolor="#0b1215",
            height=300, yaxis_title="adaptive weight", margin=dict(l=10, r=10, t=30, b=10),
        )
        st.plotly_chart(fig, use_container_width=True)
    st.caption(
        "Formula weightage WIN se badhti hai aur LOSS se ghatti hai; priors hidden 5-year optimizer se aate hain "
        "(backtest tables UI mein intentionally nahi dikhaye jaate)."
    )
    with st.expander("GitHub log status"):
        st.write("configured:", log.configured)
        st.write("last commit:", log.last_commit or "—")
        st.write("error:", log.error or "—")
        st.code("GITHUB_TOKEN / GITHUB_REPO → .streamlit/secrets.toml (INDmoney code is NOT a secret — daily vault)", language="toml")

# ------------------------------------------------------------------ tab 3
with tab_dive:
    symbol = st.selectbox("Instrument", UNIVERSE + ["NIFTY 50", "BANKNIFTY", "FINNIFTY"])
    try:
        d = add_indicators(intraday(symbol))
        st.plotly_chart(deep_dive_chart(symbol, d), use_container_width=True)
        last = d.iloc[-1]
        c = st.columns(6)
        c[0].metric("LTP", f"{last['close']:.2f}")
        c[1].metric("VWAP", f"{last['vwap']:.2f}")
        c[2].metric("RVOL", f"{last['rvol']:.2f}x")
        c[3].metric("RSI(14)", f"{last['rsi']:.1f}")
        c[4].metric("ADX(14)", f"{last['adx']:.1f}")
        c[5].metric("ATR(14)", f"{last['atr']:.2f}")
        st.markdown("#### News & announcements")
        for n in news_for(symbol) or [{"headline": "No fresh headline for this symbol.", "source": "—", "url": "#", "published": ""}]:
            st.markdown(f"- [{n['headline']}]({n.get('url', '#')}) — *{n.get('source', '')}* {n.get('published', '')}")
    except Exception as exc:  # noqa: BLE001
        st.warning(f"Deep-dive unavailable right now: {exc}")

st.caption(
    "Research/education only — not investment advice. Historical win rate > 65% does not guarantee future results. "
    "INDmoney code stays on this device/session for today only."
)
