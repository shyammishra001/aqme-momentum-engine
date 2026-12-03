"""
AlphaPulse India — GitHub CSV auto-storage + self-learning feedback loop
=======================================================================
Every generated signal is committed to signals_log.csv inside your GitHub
repository via PyGithub. A background evaluator marks OPEN signals WIN/LOSS
against live LTP, and adaptive rule weights are recomputed from the results.

Secrets are never hardcoded — they come from `st.secrets` (Streamlit Cloud)
or environment variables (local runs).
"""
from __future__ import annotations

import io
import os
from datetime import datetime, timezone
from typing import Callable, Dict, Optional

import pandas as pd
from github import Github, InputFileContent
from github.GithubException import GithubException, UnknownObjectException

CSV_COLUMNS = [
    "timestamp", "symbol", "direction", "instrument", "entry", "stop_loss",
    "target1", "target2", "formula", "confidence_score", "status", "reason",
]

MIN_WIN_RATE = 0.65
WEIGHT_UP = 0.07      # reward for a WIN
WEIGHT_DOWN = 0.05    # penalty for a LOSS
WEIGHT_MIN, WEIGHT_MAX = 0.30, 2.50


def _secret(key: str, default: str = "") -> str:
    """Read from st.secrets first, then environment. Nothing is hardcoded."""
    try:
        import streamlit as st
        if "secrets" in dir(st) and key in st.secrets:
            return str(st.secrets[key])
    except Exception:
        pass
    return os.environ.get(key, default)


class SignalLog:
    """Commit-safe wrapper around signals_log.csv in a GitHub repository."""

    def __init__(
        self,
        token: Optional[str] = None,
        repo_name: Optional[str] = None,
        branch: str = "main",
        path: str = "signals_log.csv",
    ):
        self.token = token or _secret("GITHUB_TOKEN")
        self.repo_name = repo_name or _secret("GITHUB_REPO")
        self.branch = branch or _secret("GITHUB_BRANCH", "main")
        self.path = path
        self._repo = None
        self.last_commit: Optional[str] = None
        self.error: Optional[str] = None

    # ------------------------------------------------------------- plumbing
    @property
    def configured(self) -> bool:
        return bool(self.token and self.repo_name)

    def repo(self):
        if not self.configured:
            raise RuntimeError("GITHUB_TOKEN / GITHUB_REPO not configured (st.secrets)")
        if self._repo is None:
            self._repo = Github(self.token).get_repo(self.repo_name)
        return self._repo

    def _read_sha(self) -> Optional[str]:
        try:
            return self.repo().get_contents(self.path, ref=self.branch).sha
        except UnknownObjectException:
            return None

    # ----------------------------------------------------------------- read
    def load(self) -> pd.DataFrame:
        if not self.configured:
            return pd.DataFrame(columns=CSV_COLUMNS)
        try:
            content = self.repo().get_contents(self.path, ref=self.branch)
            raw = content.decoded_content.decode("utf-8-sig")
            df = pd.read_csv(io.StringIO(raw))
        except UnknownObjectException:
            return pd.DataFrame(columns=CSV_COLUMNS)
        except Exception as exc:  # noqa: BLE001
            self.error = f"read failed: {exc}"
            return pd.DataFrame(columns=CSV_COLUMNS)
        for col in CSV_COLUMNS:
            if col not in df.columns:
                df[col] = None
        return df[CSV_COLUMNS]

    # --------------------------------------------------------------- write
    def _write(self, df: pd.DataFrame, message: str) -> bool:
        if not self.configured:
            self.error = "GitHub not configured — log kept in memory only"
            return False
        csv = df.to_csv(index=False)
        sha = self._read_sha()
        try:
            if sha:
                self.repo().update_contents(
                    self.path, message, csv, sha, branch=self.branch,
                    committer=None,
                )
            else:
                self.repo().create_file(
                    self.path, message, csv, branch=self.branch,
                )
            self.last_commit = f"{message} @ {datetime.now(timezone.utc).isoformat(timespec='seconds')}"
            self.error = None
            return True
        except GithubException as exc:
            self.error = f"commit failed: {exc.status} {exc.data}"
            return False

    def append(self, signal: Dict) -> pd.DataFrame:
        """Commit one freshly generated signal with Status=OPEN."""
        df = self.load()
        row = {c: signal.get(c, "") for c in CSV_COLUMNS}
        row["timestamp"] = signal.get("timestamp") or datetime.now(timezone.utc).isoformat(timespec="seconds")
        row["status"] = "OPEN"
        df = pd.concat([df, pd.DataFrame([row])], ignore_index=True)
        self._write(df, f"AlphaPulse: log {row['symbol']} {row['direction']} conf={row['confidence_score']}")
        return df

    def set_status(self, index: int, status: str, closed_at: Optional[str] = None) -> pd.DataFrame:
        df = self.load()
        if index in df.index:
            df.loc[index, "status"] = status
            if closed_at:
                df.loc[index, "reason"] = f"{df.loc[index, 'reason']} [closed {closed_at}]"
            self._write(df, f"AlphaPulse: {df.loc[index, 'symbol']} → {status}")
        return df

    def history(self) -> pd.DataFrame:
        return self.load()


# ---------------------------------------------------------- self-learning
def evaluate_open(
    df: pd.DataFrame,
    ltp_lookup: Callable[[str], float],
    clock: Optional[Callable[[], datetime]] = None,
) -> pd.DataFrame:
    """Mark OPEN rows WIN / LOSS by comparing live LTP with SL and Target1."""
    now = (clock or (lambda: datetime.now(timezone.utc)))().isoformat(timespec="seconds")
    if df.empty:
        return df
    for i, row in df.iterrows():
        if str(row.get("status", "")).upper() != "OPEN":
            continue
        try:
            ltp = float(ltp_lookup(str(row["symbol"])))
        except Exception:
            continue
        entry, sl, t1 = float(row["entry"]), float(row["stop_loss"]), float(row["target1"])
        long = str(row["direction"]).upper().startswith("BULL")
        hit_sl = (ltp <= sl) if long else (ltp >= sl)
        hit_t = (ltp >= t1) if long else (ltp <= t1)
        if hit_sl:
            df.loc[i, "status"] = "LOSS"
            df.loc[i, "reason"] = f"{row['reason']} [SL hit @ {ltp} {now}]"
        elif hit_t:
            df.loc[i, "status"] = "WIN"
            df.loc[i, "reason"] = f"{row['reason']} [Target1 hit @ {ltp} {now}]"
    return df


def adaptive_weights(
    df: pd.DataFrame,
    prior: Optional[Dict[str, float]] = None,
    backtest_win_rate: Optional[Dict[str, float]] = None,
) -> Dict[str, float]:
    """
    Continuous learning: formula weight = f(live WIN/LOSS, backtest accuracy).
    Rules that keep winning gain weight (more signal credit, higher confidence),
    rules that keep losing are throttled toward WEIGHT_MIN.
    """
    weights: Dict[str, float] = dict(prior or {})
    if df is None or df.empty:
        return weights
    settled = df[df["status"].isin(["WIN", "LOSS"])]
    for formula, grp in settled.groupby("formula"):
        wins = int((grp["status"] == "WIN").sum())
        losses = int((grp["status"] == "LOSS").sum())
        total = wins + losses
        live_wr = wins / total if total else 0.5
        bt = (backtest_win_rate or {}).get(str(formula), 0.65)
        # Bayesian-ish blend: live evidence shrinks toward the backtest prior
        blended = (live_wr * total + bt * 6) / (total + 6)
        delta = (blended - MIN_WIN_RATE) * 2.0
        base = weights.get(str(formula), 1.0)
        new = base + WEIGHT_UP if delta > 0 else base - WEIGHT_DOWN
        weights[str(formula)] = round(max(WEIGHT_MIN, min(WEIGHT_MAX, new)), 3)
    return weights


def confidence_with_weights(base: float, formula: str, weights: Dict[str, float]) -> int:
    """Scale the raw confidence by the learned weight of the firing formula."""
    w = weights.get(formula, 1.0)
    return int(max(35, min(98, round(base * (0.75 + 0.25 * min(w, 2.0))))))
