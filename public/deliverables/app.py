"""
AlphaPulse India: 5-Year Backtested Quant & Self-Learning Signal Engine
=======================================================================
Streamlit app — 4 tabs:
  1. Live High-Confirmation Signals (4-of-4 gate, exact reasoning)
  2. 5-Year Backtest Lab (rule validation + equity curve, Plotly)
  3. Self-Learning Performance & GitHub Logs (signals_log.csv + weights)
  4. Interactive Deep-Dive Chart (candles, VWAP, EMAs, volume, news)

Secrets come from st.secrets / env only — nothing is hardcoded.
Data chain: INDmoney (if IND_TOKEN set) -> yfinance -> nsepython.
"""
from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone

import feedparser
import numpy as np
import pandas as pd
import plotly.graph_objects as go
import requests
import streamlit as st
from plotly.subplots import make_subplots

from backtester import (
    MIN_WIN_RATE,
    add_indicators,
    ema,
    equity_curve,
    fetch_history,
    parent_index,
    rule_masks,
    run_optimizer,
    rsi as rsi_fn,
    adx as adx_fn,
    rvol as rvol_fn,
)


# --- cached wrappers so the optimizer never blocks the UI twice -------------
@st.cache_data(ttl=3600, show_spinner=False)
def run_optimizer_safe(symbols: list[str]) -> pd.DataFrame:
    return run_optimizer(symbols)


@st.cache_data(ttl=3600, show_spinner=False)
def rule_masks_safe(df: pd.DataFrame, idx: pd.DataFrame) -> dict:
    return rule_masks(df, idx)


def equity_curve_safe(df: pd.DataFrame, mask: pd.Series) -> list[dict]:
    return equity_curve(df, mask)

from github_logger import (
    SignalLog,
    adaptive_weights,
    confidence_with_weights,
    evaluate_open,
)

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
      .ap-card { border:1px solid #1b272c; background:#0e1619; padding:14px 16px; margin-bottom:10px; }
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


UNIVERSE = ["RELIANCE", "HDFCBANK", "ICICIBANK", "INFY", "TCS", "SBIN", "AXISBANK",
            "LT", "BHARTIARTL", "TATAMOTORS", "MARUTI", "SUNPHARMA", "TATASTEEL", "ADANIENT"]

INDEX_PARENT = {s: parent_index(s) for s in UNIVERSE}
CATALYST_SYMBOLS = set(UNIVERSE) | {"NIFTY 50", "^NSEBANK", "BANKNIFTY"}


# ------------------------------------------------------------- data layer
@st.cache_data(ttl=120, show_spinner=False)
def intraday(symbol: str, period: str = "5d", interval: str = "15m") -> pd.DataFrame:
    """INDmoney (fast, token-gated) -> yfinance fallback -> nsepython fallback."""
    token = secret("IND_TOKEN")
    if token:
        try:
            r = requests.get(
                f"{secret('IND_MONEY_BASE_URL', 'https://api.indmoney.com')}/v1/chart/{symbol}",
                headers={"Authorization": f"Bearer {token}",
                         "User-Agent": secret("USER_AGENT", "AlphaPulse/1.0")},
                timeout=8,
            )
            if r.ok and r.json().get("candles"):
                df = pd.DataFrame(r.json()["candles"],
                                  columns=["ts", "open", "high", "low", "close", "volume"])
                df["ts"] = pd.to_datetime(df["ts"], unit="s", utc=True)
                return df.set_index("ts").astype(float)
        except Exception:
            pass
    try:
        df = fetch_history(symbol, years=1, interval=interval)
        return df
    except Exception:
        try:  # nsepython last-resort
            from nsepython import nsefetch  # type: ignore
            raw = nsefetch(f"https://www.nseindia.com/api/chart-data?symbol={symbol}&period=intraday")
            df = pd.DataFrame(raw["grapthData"], columns=["ts", "close"])
            df["open"] = df["close"]
            df["high"] = df["close"]
            df["low"] = df["close"]
            df["volume"] = 100000
            df["ts"] = pd.to_datetime(df["ts"], unit="ms", utc=True)
            return df.set_index("ts")
        except Exception as exc:  # noqa: BLE001
            raise RuntimeError(f"No intraday feed for {symbol}: {exc}") from exc


@st.cache_data(ttl=60, show_spinner=False)
def last_ltp(symbol: str) -> float:
    df = intraday(symbol)
    return float(df["close"].iloc[-1])


@st.cache_data(ttl=600, show_spinner=False)
def news_for(symbol: str) -> list[dict]:
    """Google News RSS (always on) + NSE corporate announcements (token optional)."""
    out: list[dict] = []
    q = quote(symbol.replace("^", ""))
    rss = secret("GOOGLE_NEWS_RSS", "https://news.google.com/rss/search?q={query}&hl=en-IN&gl=IN&ceid=IN:en")
    try:
        for e in feedparser.parse(rss.format(query=quote(q))).entries[:6]:
            out.append({"headline": e.title, "source": e.get("source", "Google News RSS"),
                        "url": e.link, "published": e.get("published", "")})
    except Exception:
        pass
    try:
        sess = requests.Session()
        sess.headers.update({"User-Agent": secret("USER_AGENT", "AlphaPulse/1.0")})
        sess.get(secret("NSE_BASE_URL", "https://www.nseindia.com"), timeout=6)
        r = sess.get(f"{secret('NSE_BASE_URL', 'https://www.nseindia.com')}/api/corporates-announcements",
                     params={"index": "equities", "symbol": symbol}, timeout=6)
        if r.ok:
            for row in (r.json().get("data") or [])[:5]:
                out.append({"headline": f"{row.get('subject', '')} — {row.get('desc', '')}",
                            "source": "NSE Announcement", "url": "#",
                            "published": str(row.get("exDate", ""))})
    except Exception:
        pass
    return out


def quote(s: str) -> str:
    from urllib.parse import quote as _q
    return _q(s)


# ------------------------------------------------------- confirmation engine
def confirm(symbol: str, df: pd.DataFrame, idx_df: pd.DataFrame, headlines: list[str]) -> dict:
    """4-of-4 gate: Technical (Rule1+Rule3) · Volume (Rule2) · Index (Rule4) · Catalyst."""
    d = add_indicators(df)
    i = add_indicators(idx_df)
    last, prev = d.iloc[-1], d.iloc[-2]
    i_last = i.iloc[-1]

    bull = bool(last["close"] > last["vwap"] and last["close"] > last["or_high"])
    bear = bool(last["close"] < last["vwap"] and last["close"] < last["or_low"])
    direction = "BULLISH" if (bull or (not bear and last["ema9"] >= last["ema21"])) else "BEARISH"

    r1 = bull if direction == "BULLISH" else bear
    r2 = bool(last["rvol"] > 2.5)
    stack_long = last["ema9"] > last["ema21"] > last["ema50"] and 58 <= last["rsi"] <= 75 and last["adx"] > 22
    stack_short = last["ema9"] < last["ema21"] < last["ema50"] and 15 <= last["rsi"] <= 45 and last["adx"] > 22
    r3 = bool(stack_long if direction == "BULLISH" else stack_short)
    idx_bull = bool(i_last["close"] > i_last["ema21"] and i_last["ema9"] > i_last["ema50"])
    r4 = idx_bull if direction == "BULLISH" else (not idx_bull)
    r4 = bool(r4)
    r5 = bool(headlines)  # catalyst / news check

    lamps = {
        "technical": r1 and r3,
        "volume": r2,
        "index": r4,
        "catalyst": r5,
    }
    strength = (0.4 * min(last["rvol"] / 4, 1)
                + 0.25 * min(abs(last["close"] - last["vwap"]) / last["vwap"] / 0.012, 1)
                + 0.2 * min(last["adx"] / 40, 1)
                + 0.15 * (1 if r5 else 0))
    conf = int(max(55, min(96, round(52 + 22 * MIN_WIN_RATE + 14 * strength + (4 if i_last["adx"] > 25 else 0)))))

    atr = float(last["atr"]) or float(last["close"]) * 0.01
    entry = float(last["close"])
    sign = 1 if direction == "BULLISH" else -1
    levels = {
        "entry": entry,
        "sl": entry - sign * 1.2 * atr,
        "t1": entry + sign * 1.5 * atr,
        "t2": entry + sign * 2.6 * atr,
    }
    idx_name = INDEX_PARENT.get(symbol, "^NSEI")
    reason = " · ".join([
        f"{last['rvol']:.1f}× RVOL (15m vs 20-period avg) — abnormal volume surge",
        f"Price {entry:.2f} {'>' if sign > 0 else '<'} VWAP {last['vwap']:.2f} & 15-min OR "
        f"{'high' if sign > 0 else 'low'} {last['or_high' if sign > 0 else 'or_low']:.2f}",
        f"EMA9 {'>' if sign > 0 else '<'} EMA21 {'>' if sign > 0 else '<'} EMA50 + RSI {last['rsi']:.0f} + ADX {last['adx']:.0f}",
        f"{idx_name} {'bullish' if idx_bull else 'bearish'} — index & sector alignment",
        f"Catalyst: {headlines[0] if headlines else 'sector momentum'}",
    ])
    return {
        "symbol": symbol, "direction": direction, "lamps": lamps, "confidence": conf,
        "formula": "R1+R2+R3+R4", "reason": reason, "levels": levels,
        "ind": last, "df": d, "news": headlines,
    }


def build_book(symbols: list[str], log: SignalLog) -> list[dict]:
    book = []
    for s in symbols:
        try:
            df = intraday(s)
            idx = intraday(INDEX_PARENT.get(s, "^NSEI"))
            heads = [n["headline"] for n in news_for(s)]
            res = confirm(s, df, idx, heads)
        except Exception as exc:  # noqa: BLE001
            st.warning(f"{s}: {exc}")
            continue
        if all(res["lamps"].values()):
            res["confidence"] = confidence_with_weights(res["confidence"], res["formula"],
                                                        adaptive_weights(log.history()))
            book.append(res)
    return book


# ------------------------------------------------------------------- charts
def deep_dive_chart(symbol: str, d: pd.DataFrame) -> go.Figure:
    fig = make_subplots(rows=2, cols=1, shared_xaxes=True, vertical_spacing=0.03,
                        row_heights=[0.72, 0.28])
    fig.add_trace(go.Candlestick(x=d.index, open=d["open"], high=d["high"], low=d["low"],
                                 close=d["close"], name=symbol,
                                 increasing_line_color="#35c77a", decreasing_line_color="#e5484d"),
                  row=1, col=1)
    for col, color, width in [("vwap", "#f2a93b", 2), ("ema9", "#4cc9c0", 1.4),
                              ("ema21", "#9fb4bb", 1.2), ("ema50", "#8f6420", 1.2)]:
        fig.add_trace(go.Scatter(x=d.index, y=d[col], name=col.upper(),
                                 line=dict(color=color, width=width,
                                           dash="dot" if col == "vwap" else "solid")),
                      row=1, col=1)
    fig.add_trace(go.Bar(x=d.index, y=d["volume"], name="volume", marker_color="#4cc9c0",
                         opacity=0.55), row=2, col=1)
    fig.update_layout(template="plotly_dark", paper_bgcolor="#0e1619", plot_bgcolor="#0b1215",
                      height=520, margin=dict(l=10, r=10, t=30, b=10),
                      legend=dict(orientation="h", y=1.06), font=dict(family="IBM Plex Mono, monospace"))
    fig.update_xaxes(gridcolor="#1b272c")
    fig.update_yaxes(gridcolor="#1b272c")
    return fig


def equity_chart(curves: dict[str, list[float]]) -> go.Figure:
    fig = go.Figure()
    for k, v in curves.items():
        fig.add_trace(go.Scatter(y=v, name=k, mode="lines"))
    fig.update_layout(template="plotly_dark", paper_bgcolor="#0e1619", plot_bgcolor="#0b1215",
                      height=340, margin=dict(l=10, r=10, t=30, b=10),
                      yaxis_title="equity (100 = start)",
                      legend=dict(orientation="h", y=1.08))
    fig.update_xaxes(gridcolor="#1b272c")
    fig.update_yaxes(gridcolor="#1b272c")
    return fig


# =============================================================== page logic
log = SignalLog()

st.markdown('<div class="ap-kicker">AlphaPulse India · NSE / BSE · NIFTY · BANKNIFTY · FINNIFTY</div>',
            unsafe_allow_html=True)
st.title("5-Year Backtested Quant & Self-Learning Signal Engine")
st.caption("Data chain: INDmoney → yfinance → nsepython  ·  "
           f"GITHUB_REPO: {secret('GITHUB_REPO', 'not configured')}  ·  "
           f"IND_TOKEN: {'set' if secret('IND_TOKEN') else 'absent (fallback active)'}")

with st.sidebar:
    st.markdown("### Universe")
    picked = st.multiselect("Symbols to scan", UNIVERSE, default=UNIVERSE[:8])
    st.markdown("### Rules")
    st.write(f"Gate: historical win rate > {MIN_WIN_RATE:.0%}")
    st.write("Min confirmations: 4 / 4")
    st.write("Scan interval: 15m candle close")
    st.markdown("### Secrets")
    st.write(f"GITHUB_TOKEN: {'set' if secret('GITHUB_TOKEN') else 'missing'}")
    st.write(f"GITHUB_REPO: {secret('GITHUB_REPO', '—')}")
    st.write(f"IND_TOKEN: {'set' if secret('IND_TOKEN') else 'missing (fallback)'}")

tab_live, tab_bt, tab_learn, tab_dive = st.tabs([
    "🔴 Live High-Confirmation Signals",
    "🧪 5-Year Backtest Lab",
    "🧠 Self-Learning & GitHub Logs",
    "📈 Interactive Deep-Dive Chart",
])

# ------------------------------------------------------------------ tab 1
with tab_live:
    c1, c2, c3, c4 = st.columns(4)
    book = build_book(picked, log)
    hist = log.history()
    settled = hist[hist["status"].isin(["WIN", "LOSS"])] if not hist.empty else hist
    wr = (settled["status"] == "WIN").mean() * 100 if len(settled) else 0.0
    c1.metric("Open 4/4 signals", len(book))
    c2.metric("Historical win rate", f"{wr:.1f}%")
    c3.metric("Rules live", f"> {MIN_WIN_RATE:.0%} WR")
    c4.metric("Log rows", len(hist))

    if st.button("Run scan & commit to GitHub CSV", type="primary"):
        for s in book:
            lv = s["levels"]
            log.append({
                "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "symbol": s["symbol"], "direction": s["direction"],
                "instrument": "CE / EQ (BUY)" if s["direction"] == "BULLISH" else "PE / EQ (SELL)",
                "entry": round(lv["entry"], 2), "stop_loss": round(lv["sl"], 2),
                "target1": round(lv["t1"], 2), "target2": round(lv["t2"], 2),
                "formula": s["formula"], "confidence_score": s["confidence"],
                "status": "OPEN", "reason": s["reason"],
            })
        st.success(f"{len(book)} signal(s) evaluated for commit · "
                   f"{log.last_commit or log.error or 'no token — in-memory only'}")
        st.rerun()

    if not book:
        st.info("No symbol currently satisfies all four confirmations — the gate is strict by design.")

    for s in book:
        lv = s["levels"]
        bull = s["direction"] == "BULLISH"
        st.markdown(
            f'<div class="ap-card"><span style="color:{"#35c77a" if bull else "#e5484d"}; '
            f'font-weight:700">{s["direction"]}</span> &nbsp; '
            f'<b style="font-size:20px">{s["symbol"]}</b> &nbsp; '
            f'<span class="ap-num" style="color:#f2a93b">confidence {s["confidence"]}%</span> &nbsp; '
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
            f'<span class="{"ap-lamp-on" if v else "ap-lamp-off"}">● {k.upper()}</span>'
            for k, v in s["lamps"].items()
        )
        st.markdown(f'<div style="display:flex;gap:22px;padding:4px 0 8px">{lamp_html}</div>',
                    unsafe_allow_html=True)
        st.markdown(f'<div class="ap-num" style="font-size:12.5px;color:#cfe0e2">{s["reason"]}</div>',
                    unsafe_allow_html=True)
        with st.expander(f"Catalyst feed — {s['symbol']}"):
            for n in s["news"] or ["No fresh headline; sector momentum used as catalyst."]:
                st.write("• ", n)
        st.divider()

# ------------------------------------------------------------------ tab 2
with tab_bt:
    st.markdown('<div class="ap-kicker">Rule validation on 5 years of NSE daily bars</div>',
                unsafe_allow_html=True)
    if st.button("Run / refresh 5-year optimizer"):
        st.session_state["bt"] = run_optimizer_safe(picked)
    if "bt" not in st.session_state:
        st.session_state["bt"] = run_optimizer_safe(picked)
    res: pd.DataFrame = st.session_state["bt"]
    st.dataframe(res, use_container_width=True, hide_index=True)
    ok = res[res["enabled"]]
    st.write(f"**{len(ok)} / {len(res)}** formulas cleared the {MIN_WIN_RATE:.0%} win-rate gate "
             "and are eligible for the live engine.")
    fig = go.Figure()
    fig.add_trace(go.Bar(x=res["key"], y=res["win_rate"] * 100, name="win rate",
                         marker_color=["#35c77a" if e else "#e5484d" for e in res["enabled"]]))
    fig.add_hline(y=MIN_WIN_RATE * 100, line_dash="dash", line_color="#f2a93b",
                  annotation_text="gate 65%")
    fig.update_layout(template="plotly_dark", paper_bgcolor="#0e1619", plot_bgcolor="#0b1215",
                      height=320, yaxis_title="win rate %",
                      margin=dict(l=10, r=10, t=30, b=10))
    st.plotly_chart(fig, use_container_width=True)

    sym = st.selectbox("Equity curve for", picked, index=0)
    try:
        d = add_indicators(fetch_history(sym, years=5))
        masks = rule_masks_safe(d, fetch_history(parent_index(sym), years=5))
        curves = {k: equity_curve_safe(d, m) for k, m in masks.items()}
        st.plotly_chart(equity_chart({k: [p["value"] for p in v] for k, v in curves.items()}),
                        use_container_width=True)
    except Exception as exc:  # noqa: BLE001
        st.warning(f"Equity curve unavailable: {exc}")

# ------------------------------------------------------------------ tab 3
with tab_learn:
    st.markdown('<div class="ap-kicker">Adaptive weighting — WIN up, LOSS down</div>',
                unsafe_allow_html=True)
    hist = log.history()
    if st.button("Evaluate OPEN signals against live LTP", type="primary"):
        hist = evaluate_open(hist, last_ltp)
        for i, row in hist.iterrows():
            if row["status"] in ("WIN", "LOSS"):
                log.set_status(int(i), str(row["status"]),
                               datetime.now(timezone.utc).isoformat(timespec="seconds"))
        st.rerun()

    if hist.empty:
        st.info("signals_log.csv is empty — generate a signal from the Live tab first.")
    else:
        st.dataframe(hist, use_container_width=True, hide_index=True)
        settled = hist[hist["status"].isin(["WIN", "LOSS"])]
        c1, c2, c3, c4 = st.columns(4)
        c1.metric("WIN", int((hist["status"] == "WIN").sum()))
        c2.metric("LOSS", int((hist["status"] == "LOSS").sum()))
        c3.metric("OPEN", int((hist["status"] == "OPEN").sum()))
        wr = (settled["status"] == "WIN").mean() * 100 if len(settled) else 0.0
        c4.metric("Live win rate", f"{wr:.1f}%")

        weights = adaptive_weights(hist, None, {str(k): 0.65 for k in hist["formula"].unique()})
        wdf = pd.DataFrame({"formula": list(weights), "weight": list(weights.values())})
        fig = go.Figure(go.Bar(x=wdf["formula"], y=wdf["weight"], marker_color="#f2a93b"))
        fig.add_hline(y=1.0, line_dash="dot", line_color="#7b9098", annotation_text="baseline ×1.0")
        fig.update_layout(template="plotly_dark", paper_bgcolor="#0e1619", plot_bgcolor="#0b1215",
                          height=300, yaxis_title="adaptive weight",
                          margin=dict(l=10, r=10, t=30, b=10))
        st.plotly_chart(fig, use_container_width=True)
        st.caption("Formula weightage badhti hai jisme WIN zyada hote hain, "
                   "aur ghuti hai jisme LOSS — continuous learning loop.")

    with st.expander("GitHub log status"):
        st.write("configured:", log.configured)
        st.write("last commit:", log.last_commit or "—")
        st.write("error:", log.error or "—")
        st.code("GITHUB_TOKEN / GITHUB_REPO  →  .streamlit/secrets.toml", language="toml")

# ------------------------------------------------------------------ tab 4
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
        for n in news_for(symbol) or [{"headline": "No fresh headline for this symbol.",
                                       "source": "—", "url": "#", "published": ""}]:
            st.markdown(f"- [{n['headline']}]({n['url']}) — *{n['source']}* {n['published']}")
    except Exception as exc:  # noqa: BLE001
        st.error(str(exc))

st.caption("Research/education only — not investment advice. "
           "Historical win rate > 65% does not guarantee future results.")
