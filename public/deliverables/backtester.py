"""
AlphaPulse India — 5-Year Backtest & Formula Optimizer (CRASH-HARDENED)
=======================================================================
Tests every momentum / breakout rule on 5 years of NSE daily data (yfinance),
produces Win Rate, Risk:Reward, Max Drawdown and Profit Factor per rule, and
gates the live engine: only rules with historical Win Rate > 65% are enabled.

v2 fixes (03-Dec-2026):
  * run_optimizer() can NO LONGER raise KeyError('win_rate'):
      - empty/partial results return a DataFrame pre-built with ALL columns,
      - sort_values is guarded by an explicit column + length check,
      - every symbol/rule is wrapped in try/except so one bad feed cannot
        kill the whole app.
  * min_trades gate so a rule that fired twice cannot claim a 100% win rate.
  * The Streamlit app now runs this module HEADLESS (no backtest tab):
    its output only tunes gates + adaptive weights.

Pure pandas/numpy — no Streamlit imports so it can run headless in CI.
"""
from __future__ import annotations

from dataclasses import dataclass, asdict, field
from typing import Dict, List, Optional

import numpy as np
import pandas as pd
import yfinance as yf

LOOKBACK_YEARS = 5
MIN_WIN_RATE = 0.65
MIN_TRADES = 8          # a rule needs at least this many trades to be trusted
ATR_N = 14
SL_ATR = 1.2
TP1_ATR = 1.5
TP2_ATR = 2.6
MAX_HOLD_DAYS = 10

OUT_COLUMNS = [
    "key", "name", "win_rate", "avg_rr", "max_drawdown",
    "profit_factor", "trades", "exposure", "enabled",
]

# parent index used by Rule 4 (index & sector alignment)
INDEX_MAP = {
    "HDFCBANK": "^NSEBANK", "ICICIBANK": "^NSEBANK", "SBIN": "^NSEBANK",
    "AXISBANK": "^NSEBANK", "KOTAKBANK": "^NSEBANK", "INDUSINDBK": "^NSEBANK",
    "BAJFINANCE": "^NSEBANK", "SBILIFE": "^NSEFIN",
}
DEFAULT_INDEX = "^NSEI"


# --------------------------------------------------------------------- data
def fetch_history(symbol: str, years: int = LOOKBACK_YEARS, interval: str = "1d") -> pd.DataFrame:
    """Download OHLCV from yfinance (NSE .NS suffix), with a BSE (.BO) retry."""
    for tick in (f"{symbol}.NS", f"{symbol}.BO", symbol):
        try:
            df = yf.download(
                tick, period=f"{years}y", interval=interval,
                auto_adjust=True, progress=False, threads=False,
            )
        except Exception:
            continue
        if df is None or df.empty:
            continue
        if isinstance(df.columns, pd.MultiIndex):
            df.columns = df.columns.get_level_values(0)
        df = df[[c for c in ["Open", "High", "Low", "Close", "Volume"] if c in df.columns]]
        df.columns = [c.lower() for c in df.columns]
        df = df.dropna().sort_index()
        if len(df) > 60:
            return df
    raise RuntimeError(f"No history returned for {symbol} from yfinance fallback chain")


def parent_index(symbol: str) -> str:
    return INDEX_MAP.get(str(symbol).upper(), DEFAULT_INDEX)


# --------------------------------------------------------------- indicators
def ema(s: pd.Series, n: int) -> pd.Series:
    return s.ewm(span=n, adjust=False).mean()


def rsi(close: pd.Series, n: int = 14) -> pd.Series:
    d = close.diff()
    up = d.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean()
    dn = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()
    rs = up / dn.replace(0, np.nan)
    return (100 - 100 / (1 + rs)).fillna(50)


def atr(df: pd.DataFrame, n: int = ATR_N) -> pd.Series:
    pc = df["close"].shift(1)
    tr = pd.concat([
        df["high"] - df["low"],
        (df["high"] - pc).abs(),
        (df["low"] - pc).abs(),
    ], axis=1).max(axis=1)
    return tr.ewm(alpha=1 / n, adjust=False).mean()


def adx(df: pd.DataFrame, n: int = 14) -> pd.Series:
    up = df["high"].diff()
    dn = -df["low"].diff()
    plus_dm = np.where((up > dn) & (up > 0), up, 0.0)
    minus_dm = np.where((dn > up) & (dn > 0), dn, 0.0)
    tr = atr(df, n).replace(0, np.nan)
    plus_di = 100 * pd.Series(plus_dm, index=df.index).ewm(alpha=1 / n, adjust=False).mean() / tr
    minus_di = 100 * pd.Series(minus_dm, index=df.index).ewm(alpha=1 / n, adjust=False).mean() / tr
    dx = 100 * (plus_di - minus_di).abs() / (plus_di + minus_di).replace(0, np.nan)
    return dx.ewm(alpha=1 / n, adjust=False).mean().fillna(0)


def vwap(df: pd.DataFrame, n: int = 20) -> pd.Series:
    tp = (df["high"] + df["low"] + df["close"]) / 3
    pv = (tp * df["volume"]).rolling(n, min_periods=1).sum()
    return pv / df["volume"].rolling(n, min_periods=1).sum().replace(0, np.nan)


def rvol(df: pd.DataFrame, n: int = 20) -> pd.Series:
    return df["volume"] / df["volume"].rolling(n, min_periods=1).mean().replace(0, np.nan)


def add_indicators(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    out["ema9"], out["ema21"], out["ema50"] = ema(out["close"], 9), ema(out["close"], 21), ema(out["close"], 50)
    out["rsi"] = rsi(out["close"], 14)
    out["adx"] = adx(out, 14)
    out["atr"] = atr(out, ATR_N)
    out["vwap"] = vwap(out, 20)
    out["rvol"] = rvol(out, 20)
    # 15-min opening-range proxy on daily bars = prior day's high/low
    out["or_high"] = out["high"].shift(1)
    out["or_low"] = out["low"].shift(1)
    return out


# ------------------------------------------------------------------- rules
def rule_masks(df: pd.DataFrame, idx: Optional[pd.DataFrame] = None) -> Dict[str, pd.Series]:
    bull_trend = (df["ema9"] > df["ema21"]) & (df["ema21"] > df["ema50"])
    bear_trend = (df["ema9"] < df["ema21"]) & (df["ema21"] < df["ema50"])
    rsi_ok_long = (df["rsi"] >= 58) & (df["rsi"] <= 75)
    rsi_ok_short = (df["rsi"] <= 45) & (df["rsi"] >= 15)

    r1_long = (df["close"] > df["vwap"]) & (df["close"] > df["or_high"])
    r1_short = (df["close"] < df["vwap"]) & (df["close"] < df["or_low"])
    r2 = df["rvol"] > 3.0
    r3_long = bull_trend & rsi_ok_long & (df["adx"] > 22)
    r3_short = bear_trend & rsi_ok_short & (df["adx"] > 22)

    if idx is not None and not idx.empty:
        aligned = idx.reindex(df.index).ffill()
        idx_bull = aligned["close"] > ema(aligned["close"], 21)
        idx_bear = aligned["close"] < ema(aligned["close"], 21)
    else:
        idx_bull = pd.Series(True, index=df.index)
        idx_bear = pd.Series(True, index=df.index)

    long_ok = r1_long & r2 & r3_long & idx_bull
    short_ok = r1_short & r2 & r3_short & idx_bear

    return {
        "R1": (r1_long | r1_short).fillna(False),
        "R2": (r2 & (r1_long | r1_short)).fillna(False),
        "R3": (r3_long | r3_short).fillna(False),
        "R4": ((r1_long & idx_bull) | (r1_short & idx_bear)).fillna(False),
        "R1R2": (long_ok | short_ok).fillna(False),
        "R2R3": (r2 & (r3_long | r3_short) & (r1_long | r1_short)).fillna(False),
        "R1R2R3R4": (long_ok | short_ok).fillna(False),
    }


RULE_META = {
    "R1": "Opening Range & VWAP Breakout",
    "R2": "Abnormal Volume Surge (RVOL > 3.0x)",
    "R3": "Momentum & Trend Alignment",
    "R4": "Index & Sector Alignment",
    "R1R2": "Breakout + Volume stack",
    "R2R3": "Volume + Momentum stack",
    "R1R2R3R4": "Full 4-Confirmation Stack",
}


@dataclass
class RuleResult:
    key: str
    name: str
    win_rate: float = 0.0
    avg_rr: float = 0.0
    max_drawdown: float = 0.0
    profit_factor: float = 0.0
    trades: int = 0
    exposure: float = 0.0
    gross_win: float = 0.0
    gross_loss: float = 0.0
    equity: List[float] = field(default_factory=list)
    enabled: bool = False

    def as_dict(self) -> dict:
        return asdict(self)


def backtest_rule(df: pd.DataFrame, mask: pd.Series, key: str) -> RuleResult:
    """Long/short next-close entries with ATR stop + 2 ATR-scaled targets."""
    res = RuleResult(key=key, name=RULE_META.get(key, key))
    if df is None or df.empty:
        return res
    mask = mask.fillna(False).astype(bool)
    if len(mask) != len(df):
        mask = mask.reindex(df.index).fillna(False)
    equity, wins, losses, scratches = [100.0], 0, 0, 0
    gross_win, gross_loss = 0.0, 0.0
    rr_list: List[float] = []
    bars = df.reset_index(drop=True)
    mask = mask.reset_index(drop=True)
    i, n = 0, len(bars)
    in_trade = False
    bars_in_trade = 0

    while i < n - 1:
        if not in_trade and bool(mask.iloc[i]):
            long = bool(bars["close"].iloc[i] >= bars["vwap"].iloc[i])
            entry = float(bars["close"].iloc[i])
            a = float(bars["atr"].iloc[i]) or entry * 0.01
            sl = entry - SL_ATR * a if long else entry + SL_ATR * a
            t1 = entry + TP1_ATR * a if long else entry - TP1_ATR * a
            t2 = entry + TP2_ATR * a if long else entry - TP2_ATR * a
            in_trade, outcome, px, t1_hit = True, None, entry, False
            for j in range(i + 1, min(i + MAX_HOLD_DAYS + 1, n)):
                bars_in_trade += 1
                lo, hi = float(bars["low"].iloc[j]), float(bars["high"].iloc[j])
                if long:
                    if lo <= sl:
                        outcome, px = ("SCRATCH", sl) if t1_hit else ("LOSS", sl)
                        break
                    if hi >= t2:
                        outcome, px = "WIN", t2
                        break
                    if hi >= t1:
                        t1_hit = True
                        sl = entry  # breakeven trail after first target
                else:
                    if hi >= sl:
                        outcome, px = ("SCRATCH", sl) if t1_hit else ("LOSS", sl)
                        break
                    if lo <= t2:
                        outcome, px = "WIN", t2
                        break
                    if lo <= t1:
                        t1_hit = True
                        sl = entry
            else:
                close_out = float(bars["close"].iloc[min(i + MAX_HOLD_DAYS, n - 1)])
                pnl = (close_out - entry) if long else (entry - close_out)
                if pnl >= 0.4 * a:
                    outcome, px = "WIN", close_out
                elif pnl <= -0.4 * a:
                    outcome, px = "LOSS", close_out
                else:
                    outcome, px = "SCRATCH", close_out

            risk = abs(entry - (entry - SL_ATR * a if long else entry + SL_ATR * a)) or a
            pnl = (px - entry) if long else (entry - px)
            rr_list.append(pnl / risk)
            pct = pnl / entry * 100
            equity.append(round(equity[-1] * (1 + pct / 100), 4))
            if outcome == "WIN":
                wins += 1
                gross_win += max(pnl, 0.0)
            elif outcome == "LOSS":
                losses += 1
                gross_loss += max(-pnl, 0.0)
            else:
                scratches += 1
                if pnl > 0:
                    gross_win += pnl
                else:
                    gross_loss += -pnl
            i = min(i + MAX_HOLD_DAYS + 1, n - 1)
            in_trade = False
            continue
        i += 1

    trades = wins + losses + scratches
    res.trades = trades
    res.win_rate = round(wins / trades, 4) if trades else 0.0
    res.avg_rr = round(float(np.mean(rr_list)), 3) if rr_list else 0.0
    res.profit_factor = round(min(gross_win / gross_loss, 99.0), 2) if gross_loss > 0 else (99.0 if gross_win > 0 else 0.0)
    res.gross_win = round(gross_win, 2)
    res.gross_loss = round(gross_loss, 2)
    res.exposure = round(bars_in_trade / max(n, 1), 3)
    eq = pd.Series(equity)
    res.max_drawdown = round(float((eq / eq.cummax() - 1).min() * 100), 2) if len(eq) else 0.0
    res.equity = equity[-120:]
    res.enabled = bool(res.win_rate >= MIN_WIN_RATE and trades >= MIN_TRADES)
    return res


def equity_curve(df: pd.DataFrame, mask: pd.Series) -> List[dict]:
    """Equity path (100 = start) as JSON-friendly records for Plotly."""
    try:
        res = backtest_rule(df, mask, "curve")
        return [{"i": k, "value": v} for k, v in enumerate(res.equity or [100.0])]
    except Exception:
        return [{"i": 0, "value": 100.0}]


# --------------------------------------------------------------- optimizer
def _empty_result() -> pd.DataFrame:
    """Never let the UI touch a column-less DataFrame again."""
    return pd.DataFrame(columns=OUT_COLUMNS)


def run_optimizer(symbols: List[str], years: int = LOOKBACK_YEARS, min_trades: int = MIN_TRADES) -> pd.DataFrame:
    """
    Aggregate per-rule 5-year stats across the symbol basket.

    CRASH GUARDS:
      * per-symbol and per-rule try/except,
      * no-data path returns a fully-columned empty DataFrame,
      * sort_values is only called when the column exists AND rows > 0.
    """
    per_rule: Dict[str, List[RuleResult]] = {}
    for sym in symbols or []:
        try:
            df = fetch_history(sym, years=years)
        except Exception:
            continue
        try:
            idx = fetch_history(parent_index(sym), years=years)
        except Exception:
            idx = None
        if df is None or df.empty or len(df) < 120:
            continue
        try:
            d = add_indicators(df)
            masks = rule_masks(d, idx)
        except Exception:
            continue
        for key, m in masks.items():
            try:
                r = backtest_rule(d, m, key)
            except Exception:
                continue
            if r.trades > 0:
                per_rule.setdefault(key, []).append(r)

    rows: List[dict] = []
    for key, results in per_rule.items():
        trades = sum(r.trades for r in results)
        if trades <= 0:
            continue
        win_rate = sum(r.win_rate * r.trades for r in results) / trades
        gw = sum(r.gross_win for r in results)
        gl = sum(r.gross_loss for r in results)
        rows.append(
            {
                "key": key,
                "name": RULE_META.get(key, key),
                "win_rate": round(win_rate, 4),
                "avg_rr": round(float(np.mean([r.avg_rr for r in results])), 3),
                "max_drawdown": round(min(r.max_drawdown for r in results), 2),
                "profit_factor": round(min(gw / gl, 99.0), 2) if gl > 0 else (99.0 if gw > 0 else 0.0),
                "trades": int(trades),
                "exposure": round(float(np.mean([r.exposure for r in results])), 3),
                "enabled": bool(win_rate >= MIN_WIN_RATE and trades >= min_trades),
            }
        )

    if not rows:
        return _empty_result()

    out = pd.DataFrame(rows)
    for col in OUT_COLUMNS:
        if col not in out.columns:
            out[col] = np.nan if col not in ("key", "name") else ""
    out = out[OUT_COLUMNS]
    if len(out) and "win_rate" in out.columns:
        try:
            out = out.sort_values("win_rate", ascending=False)
        except Exception:
            pass
    return out.reset_index(drop=True)


def gate_summary(opt: pd.DataFrame) -> dict:
    """Compact headless view of the optimizer for the silent learner."""
    if opt is None or getattr(opt, "empty", True) or "key" not in getattr(opt, "columns", []):
        return {"rules": 0, "enabled": 0, "by_rule": {}, "note": "optimizer offline (no data) — gate bypassed"}
    by_rule = {
        r.key: {"win_rate": float(r.win_rate), "trades": int(r.trades), "enabled": bool(r.enabled)}
        for r in opt.itertuples()
    }
    enabled = int(opt["enabled"].sum()) if "enabled" in opt.columns else 0
    return {
        "rules": len(opt),
        "enabled": enabled,
        "by_rule": by_rule,
        "note": f"{enabled}/{len(opt)} formulas cleared the {MIN_WIN_RATE:.0%} win-rate gate",
    }
