"""
AlphaPulse India — 5-Year Backtest & Formula Optimizer
=======================================================
Tests every momentum / breakout rule on 5 years of NSE daily data (yfinance),
produces Win Rate, Risk:Reward, Max Drawdown and Profit Factor per rule, and
gates the live engine: only rules with historical Win Rate > 65% are enabled.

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
ATR_N = 14
SL_ATR = 1.2
TP1_ATR = 1.5
TP2_ATR = 2.6
MAX_HOLD_DAYS = 10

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
        df = df[[c for c in ["open", "high", "low", "close", "volume"] if c in df.columns]]
        df.columns = [c.lower() for c in df.columns]
        df = df.dropna().sort_index()
        if len(df) > 60:
            return df
    raise RuntimeError(f"No history returned for {symbol} from yfinance / INDmoney fallback")


def parent_index(symbol: str) -> str:
    return INDEX_MAP.get(symbol.upper(), DEFAULT_INDEX)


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
    tr = atr(df, n)
    plus_di = 100 * pd.Series(plus_dm, index=df.index).ewm(alpha=1 / n, adjust=False).mean() / tr
    minus_di = 100 * pd.Series(minus_dm, index=df.index).ewm(alpha=1 / n, adjust=False).mean() / tr
    dx = 100 * (plus_di - minus_di).abs() / (plus_di + minus_di).replace(0, np.nan)
    return dx.ewm(alpha=1 / n, adjust=False).fillna(0)


def vwap(df: pd.DataFrame, n: int = 20) -> pd.Series:
    tp = (df["high"] + df["low"] + df["close"]) / 3
    pv = (tp * df["volume"]).rolling(n, min_periods=1).sum()
    return pv / df["volume"].rolling(n, min_periods=1).sum().replace(0, np.nan)


def rvol(df: pd.DataFrame, n: int = 20) -> pd.Series:
    return df["volume"] / df["volume"].rolling(n, min_periods=1).mean()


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
    """Rule 1..4 boolean masks. Daily bars are the 5-year proxy for the
    15-minute opening range (documented in the app's methodology note)."""
    bull_trend = (df["ema9"] > df["ema21"]) & (df["ema21"] > df["ema50"])
    bear_trend = (df["ema9"] < df["ema21"]) & (df["ema21"] < df["ema50"])
    rsi_ok_long = (df["rsi"] >= 58) & (df["rsi"] <= 75)      # overbought-trap filter
    rsi_ok_short = (df["rsi"] <= 45) & (df["rsi"] >= 15)     # mirrored band for shorts

    r1_long = (df["close"] > df["vwap"]) & (df["close"] > df["or_high"])
    r1_short = (df["close"] < df["vwap"]) & (df["close"] < df["or_low"])
    r2 = df["rvol"] > 3.0                                    # abnormal volume surge
    r3_long = bull_trend & rsi_ok_long & (df["adx"] > 22)
    r3_short = bear_trend & rsi_ok_short & (df["adx"] > 22)

    if idx is not None:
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
        "R2R3": ((r2 & (r3_long | r3_short) & (r1_long | r1_short)).fillna(False)),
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
    equity: List[float] = field(default_factory=list)
    enabled: bool = False

    def as_dict(self) -> dict:
        return asdict(self)


def backtest_rule(df: pd.DataFrame, mask: pd.Series, key: str) -> RuleResult:
    """Long/short next-close entries with ATR stop + 2 ATR-scaled targets."""
    res = RuleResult(key=key, name=RULE_META.get(key, key))
    mask = mask.fillna(False).astype(bool)
    equity, wins, losses = [100.0], 0, 0
    gross_win, gross_loss = 0.0, 0.0
    rr_list: List[float] = []
    bars = df.reset_index(drop=True)
    mask = mask.reset_index(drop=True)
    i, n = 0, len(bars)
    in_trade = False

    while i < n - 1:
        if not in_trade and mask.iloc[i]:
            long = bool(bars["close"].iloc[i] >= bars["vwap"].iloc[i])
            entry = float(bars["close"].iloc[i])
            a = float(bars["atr"].iloc[i]) or entry * 0.01
            sl = entry - SL_ATR * a if long else entry + SL_ATR * a
            t1 = entry + TP1_ATR * a if long else entry - TP1_ATR * a
            t2 = entry + TP2_ATR * a if long else entry - TP2_ATR * a
            in_trade, outcome, px = True, None, entry
            for j in range(i + 1, min(i + MAX_HOLD_DAYS + 1, n)):
                lo, hi = float(bars["low"].iloc[j]), float(bars["high"].iloc[j])
                if long:
                    if lo <= sl:
                        outcome, px = "LOSS", sl
                        break
                    if hi >= t2:
                        outcome, px = "WIN", t2
                        break
                    if hi >= t1:
                        outcome, px = "WIN", t1
                        break
                else:
                    if hi >= sl:
                        outcome, px = "LOSS", sl
                        break
                    if lo <= t2:
                        outcome, px = "WIN", t2
                        break
                    if lo <= t1:
                        outcome, px = "WIN", t1
                        break
            if outcome is None:
                px = float(bars["close"].iloc[min(i + MAX_HOLD_DAYS, n - 1)])
                outcome = "WIN" if (px > entry) == long and px != entry else "LOSS"
            move = ((px - entry) / a) * (1 if long else -1)
            rr_list.append(move / SL_ATR)
            pnl = (px - entry) / entry * (1 if long else -1)
            equity.append(equity[-1] * (1 + pnl))
            if outcome == "WIN":
                wins += 1
                gross_win += pnl
            else:
                losses += 1
                gross_loss += abs(pnl)
            i = j if outcome else i + 1
            in_trade = False
            continue
        equity.append(equity[-1])
        i += 1

    total = wins + losses
    res.trades = total
    res.win_rate = round(wins / total, 4) if total else 0.0
    res.avg_rr = round(float(np.mean(rr_list)), 2) if rr_list else 0.0
    res.profit_factor = round(gross_win / gross_loss, 2) if gross_loss > 0 else 0.0
    peak, dd = 100.0, 0.0
    for v in equity:
        peak = max(peak, v)
        dd = max(dd, (peak - v) / peak)
    res.max_drawdown = round(dd * 100, 2)
    res.exposure = round(total / max(len(bars), 1) * 100, 2)
    res.equity = [round(v, 2) for v in equity[:: max(1, len(equity) // 260)]]
    res.enabled = res.win_rate > MIN_WIN_RATE
    return res


def run_optimizer(symbols: List[str], index_symbol: str = "^NSEI") -> pd.DataFrame:
    """Backtest every rule across the universe and pool the trade counts."""
    pooled: Dict[str, List[RuleResult]] = {k: [] for k in RULE_META}
    for sym in symbols:
        try:
            df = add_indicators(fetch_history(sym, LOOKBACK_YEARS))
            idx = add_indicators(fetch_history(parent_index(sym), LOOKBACK_YEARS))
        except Exception as exc:  # noqa: BLE001 — one bad ticker must not kill the run
            print(f"[backtest] skipped {sym}: {exc}")
            continue
        for key, mask in rule_masks(df, idx).items():
            pooled[key].append(backtest_rule(df, mask, key))
        print(f"[backtest] {sym} done")

    rows = []
    for key, results in pooled.items():
        if not results:
            continue
        trades = sum(r.trades for r in results)
        wins = sum(r.win_rate * r.trades for r in results)
        rows.append({
            "key": key,
            "name": RULE_META[key],
            "win_rate": round(wins / trades, 4) if trades else 0.0,
            "avg_rr": round(float(np.mean([r.avg_rr for r in results if r.trades])), 2),
            "max_drawdown": round(float(np.mean([r.max_drawdown for r in results if r.trades])), 2),
            "profit_factor": round(float(np.mean([r.profit_factor for r in results if r.trades])), 2),
            "trades": trades,
            "enabled": (wins / trades) > MIN_WIN_RATE if trades else False,
            "gate": f"> {MIN_WIN_RATE:.0%}",
        })
    out = pd.DataFrame(rows).sort_values("win_rate", ascending=False).reset_index(drop=True)
    return out


def equity_curve(df: pd.DataFrame, mask: pd.Series) -> List[dict]:
    r = backtest_rule(df, mask, "CUSTOM")
    return [{"day": i, "value": v} for i, v in enumerate(r.equity)]


if __name__ == "__main__":
    universe = ["RELIANCE", "HDFCBANK", "ICICIBANK", "INFY", "TCS", "SBIN", "LT", "BHARTIARTL"]
    print(run_optimizer(universe).to_string(index=False))
