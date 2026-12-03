"""
AQME self-learning loop — outcome evaluation, adaptive weight tuning and
performance statistics. The learner reads the persisted signals_log.csv (local
or GitHub) so memory survives restarts and Streamlit Cloud redeploys.
"""
from __future__ import annotations

import io
import json
import os
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from aqme_engine import DEFAULT_WEIGHTS, FACTOR_LABELS

LEARNING_RATE = 0.42
HORIZON_MIN = 15
WIN_THRESHOLD = 0.35  # % move that counts as a win when neither target nor stop was hit


# --------------------------------------------------------------------------- #
# LOG PERSISTENCE (local mirror of the GitHub CSV)
# --------------------------------------------------------------------------- #
def local_log_path() -> str:
    return os.getenv("AQME_LOG_PATH", "signals_log.csv")


def load_log(path: Optional[str] = None) -> pd.DataFrame:
    path = path or local_log_path()
    if not os.path.exists(path):
        return pd.DataFrame()
    try:
        return pd.read_csv(path)
    except Exception:
        return pd.DataFrame()


def save_log(df: pd.DataFrame, path: Optional[str] = None) -> None:
    path = path or local_log_path()
    df.to_csv(path, index=False)


def append_signals(signals: List[dict], weights: Dict[str, float], path: Optional[str] = None) -> pd.DataFrame:
    """Append new signals to the local mirror, keeping history de-duplicated."""
    from aqme_io import signals_to_dataframe, merge_csv

    new_df = signals_to_dataframe(signals, weights)
    old = load_log(path)
    merged = new_df if old.empty else merge_csv(old.to_csv(index=False), new_df)
    save_log(merged, path)
    return merged


# --------------------------------------------------------------------------- #
# WEIGHT PERSISTENCE (the "brain" of the engine)
# --------------------------------------------------------------------------- #
def weights_from_log(df: pd.DataFrame) -> Dict[str, float]:
    """Recover the latest adaptive weights from the log, else fall back to priors."""
    if df.empty or "adaptive_weights" not in df.columns:
        return dict(DEFAULT_WEIGHTS)
    for value in reversed(df["adaptive_weights"].dropna().tolist()):
        try:
            parsed = json.loads(value)
            if isinstance(parsed, dict) and parsed:
                return {k: float(parsed.get(k, DEFAULT_WEIGHTS.get(k, 0.1))) for k in DEFAULT_WEIGHTS}
        except Exception:
            continue
    return dict(DEFAULT_WEIGHTS)


def save_weights(weights: Dict[str, float], path: str = "weights.json") -> None:
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(weights, fh, indent=2)


def load_weights(path: str = "weights.json") -> Dict[str, float]:
    if not os.path.exists(path):
        return dict(DEFAULT_WEIGHTS)
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return {k: float(data.get(k, DEFAULT_WEIGHTS.get(k, 0.1))) for k in DEFAULT_WEIGHTS}
    except Exception:
        return dict(DEFAULT_WEIGHTS)


# --------------------------------------------------------------------------- #
# OUTCOME EVALUATION
# --------------------------------------------------------------------------- #
def evaluate_outcome(row: pd.Series, price: float) -> Tuple[str, float]:
    """Mark a signal to market: target, stop or time-based verdict."""
    entry = float(row["entry"])
    target = float(row["target"])
    stop = float(row["stop_loss"])
    long = str(row["direction"]).upper() == "LONG"
    pnl = (price / entry - 1) * 100 if long else (entry - price) / entry * 100
    target_hit = price >= target if long else price <= target
    stop_hit = price <= stop if long else price >= stop
    if stop_hit:
        return "LOSS", round(pnl, 2)
    if target_hit:
        return "WIN", round(pnl, 2)
    if pnl >= WIN_THRESHOLD:
        return "WIN", round(pnl, 2)
    if pnl <= -WIN_THRESHOLD:
        return "LOSS", round(pnl, 2)
    return "SCRATCH", round(pnl, 2)


def resolve_open_signals(df: pd.DataFrame, price_lookup: Dict[str, float]) -> pd.DataFrame:
    """Grade every OPEN row whose 15-minute horizon has elapsed."""
    if df.empty:
        return df
    out = df.copy()
    for idx, row in out.iterrows():
        if str(row.get("status", "OPEN")).upper() != "OPEN":
            continue
        symbol = row.get("symbol")
        price = price_lookup.get(symbol)
        if price is None:
            continue
        outcome, pnl = evaluate_outcome(row, float(price))
        out.at[idx, "status"] = "RESOLVED"
        out.at[idx, "outcome"] = outcome
        out.at[idx, "outcome_pct"] = pnl
    return out


# --------------------------------------------------------------------------- #
# ADAPTIVE WEIGHT TUNING
# --------------------------------------------------------------------------- #
def factor_matrix(df: pd.DataFrame) -> Optional[pd.DataFrame]:
    """Rebuild per-signal factor values from the stored weight snapshots + score."""
    if df.empty:
        return None
    cols = [c for c in df.columns if c.startswith("f_")]
    if not cols:
        return None
    return df[cols + ["outcome", "score"]].rename(columns=lambda c: c[2:] if c.startswith("f_") else c)


def adapt_weights(
    weights: Dict[str, float],
    resolved: pd.DataFrame,
    learning_rate: float = LEARNING_RATE,
) -> Tuple[Dict[str, float], str]:
    """
    Reinforcement step:
      edge_f = mean(f | WIN) - mean(f | LOSS)
      w_f   <- clamp(w_f + lr * edge_f, 0.025, 0.42)  then renormalise to 1.0
    """
    if resolved is None or resolved.empty:
        return weights, "No resolved samples — weights frozen."
    wins = resolved[resolved["outcome"] == "WIN"]
    losses = resolved[resolved["outcome"] == "LOSS"]
    next_weights: Dict[str, float] = {}
    edges: Dict[str, float] = {}
    for key, current in weights.items():
        col = f"f_{key}" if f"f_{key}" in resolved.columns else key
        if col not in resolved.columns:
            next_weights[key] = current
            edges[key] = 0.0
            continue
        mean_win = float(pd.to_numeric(wins[col], errors="coerce").mean()) if len(wins) else np.nan
        mean_loss = float(pd.to_numeric(losses[col], errors="coerce").mean()) if len(losses) else np.nan
        if not np.isnan(mean_win) and not np.isnan(mean_loss):
            edge = mean_win - mean_loss
        elif not np.isnan(mean_win):
            edge = mean_win - current
        elif not np.isnan(mean_loss):
            edge = current - mean_loss
        else:
            edge = 0.0
        edges[key] = edge
        next_weights[key] = float(np.clip(current + learning_rate * edge, 0.025, 0.42))
    total = sum(next_weights.values()) or 1.0
    next_weights = {k: round(v / total, 4) for k, v in next_weights.items()}
    best = max(edges, key=lambda k: edges[k])
    worst = min(edges, key=lambda k: edges[k])
    win_rate = (len(wins) / max(len(resolved), 1)) * 100
    note = (
        f"Reinforced on {len(resolved)} resolved signal(s): {win_rate:.0f}% win rate. "
        f"{FACTOR_LABELS.get(best, best)} gained weight (edge {edges[best]:+.3f}), "
        f"{FACTOR_LABELS.get(worst, worst)} penalised (edge {edges[worst]:+.3f})."
    )
    return next_weights, note


# --------------------------------------------------------------------------- #
# PERFORMANCE STATISTICS
# --------------------------------------------------------------------------- #
def performance_stats(df: pd.DataFrame) -> dict:
    if df.empty:
        return {"total": 0, "resolved": 0, "wins": 0, "losses": 0, "scratches": 0, "win_rate": 0.0, "avg_score": 0.0}
    resolved = df[df["status"].astype(str).str.upper() == "RESOLVED"] if "status" in df else df
    wins = int((resolved["outcome"] == "WIN").sum())
    losses = int((resolved["outcome"] == "LOSS").sum())
    scratches = int((resolved["outcome"] == "SCRATCH").sum())
    decided = wins + losses + scratches
    return {
        "total": int(len(df)),
        "resolved": int(len(resolved)),
        "wins": wins,
        "losses": losses,
        "scratches": scratches,
        "win_rate": round(wins / decided * 100, 1) if decided else 0.0,
        "avg_score": round(float(pd.to_numeric(df.get("score"), errors="coerce").mean() or 0), 2),
        "avg_pnl": round(float(pd.to_numeric(resolved.get("outcome_pct"), errors="coerce").mean() or 0), 2),
        "telegram_sent": int((df.get("telegram_sent") == "yes").sum()) if "telegram_sent" in df else 0,
    }


def bucket_performance(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty or "score" not in df.columns:
        return pd.DataFrame(columns=["bucket", "total", "wins", "win_rate"])
    resolved = df[df["status"].astype(str).str.upper() == "RESOLVED"].copy()
    if resolved.empty:
        return pd.DataFrame(columns=["bucket", "total", "wins", "win_rate"])
    resolved["score"] = pd.to_numeric(resolved["score"], errors="coerce")
    bins = [0, 50, 60, 70, 80, 101]
    labels = ["<50 (C)", "50-60 (B)", "60-70 (B+)", "70-80 (A)", "80+ (A+)"]
    resolved["bucket"] = pd.cut(resolved["score"], bins=bins, labels=labels, right=False)
    grouped = resolved.groupby("bucket", observed=False).agg(
        total=("outcome", "size"), wins=("outcome", lambda s: int((s == "WIN").sum()))
    )
    grouped["win_rate"] = np.where(grouped["total"] > 0, grouped["wins"] / grouped["total"].replace(0, np.nan) * 100, 0)
    return grouped.reset_index().round(1)
