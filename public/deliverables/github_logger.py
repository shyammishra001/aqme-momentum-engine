"""
AlphaPulse India — GitHub signal logger + adaptive weights (v2)
================================================================
* `signals_log.csv` lives in YOUR repo; commits carry row counts + win rate only.
* The INDmoney daily code is NEVER written here: no token column, no token in
  commit messages, no token in the CSV payload.
* Local mirror file keeps history between Streamlit Cloud sleeps.
"""
from __future__ import annotations

import base64
import os
from datetime import datetime, timezone
from typing import Callable, Dict, Optional

import pandas as pd
import requests

CSV_COLUMNS = [
    "timestamp", "symbol", "direction", "instrument", "entry", "stop_loss",
    "target1", "target2", "formula", "confidence_score", "status", "settled_at",
    "reason",
]

LOCAL_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "signals_log.csv")


def _secret(key: str, default: str = "") -> str:
    try:
        import streamlit as st

        if key in st.secrets:
            return str(st.secrets[key])
    except Exception:
        pass
    return os.environ.get(key, default)


class SignalLog:
    def __init__(self, path: str = LOCAL_PATH):
        self.path = path
        self.token = _secret("GITHUB_TOKEN")
        self.repo = _secret("GITHUB_REPO")
        self.branch = _secret("GITHUB_BRANCH", "main")
        self.csv_path = _secret("GITHUB_CSV_PATH", "signals_log.csv")
        self.configured = bool(self.token and "/" in self.repo)
        self.last_commit: Optional[str] = None
        self.error: Optional[str] = None

    # ------------------------------------------------------------ local I/O
    def history(self) -> pd.DataFrame:
        if os.path.exists(self.path):
            try:
                df = pd.read_csv(self.path)
                for col in CSV_COLUMNS:
                    if col not in df.columns:
                        df[col] = ""
                return df[CSV_COLUMNS]
            except Exception:
                return pd.DataFrame(columns=CSV_COLUMNS)
        return pd.DataFrame(columns=CSV_COLUMNS)

    def _save(self, df: pd.DataFrame) -> None:
        df = df.copy()
        for col in CSV_COLUMNS:
            if col not in df.columns:
                df[col] = ""
        df[CSV_COLUMNS].to_csv(self.path, index=False)

    def append(self, row: dict) -> pd.DataFrame:
        df = self.history()
        clean = {c: row.get(c, "") for c in CSV_COLUMNS}
        df = pd.concat([df, pd.DataFrame([clean])], ignore_index=True)
        self._save(df)
        return df

    def set_status(self, index: int, status: str, settled_at: str) -> None:
        df = self.history()
        if 0 <= index < len(df):
            df.at[df.index[index], "status"] = status
            df.at[df.index[index], "settled_at"] = settled_at
            self._save(df)

    # ----------------------------------------------------------- GitHub I/O
    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }

    def _remote(self):
        url = f"https://api.github.com/repos/{self.repo}/contents/{self.csv_path}?ref={self.branch}"
        r = requests.get(url, headers=self._headers(), timeout=20)
        if r.status_code == 404:
            return None, None
        r.raise_for_status()
        data = r.json()
        return base64.b64decode(data["content"]).decode("utf-8"), data["sha"]

    def commit(self, df: Optional[pd.DataFrame] = None) -> Optional[str]:
        """Merge remote + local by (timestamp, symbol) and push. Token never leaves headers."""
        if not self.configured:
            self.error = "GITHUB_TOKEN / GITHUB_REPO not configured — keeping an in-memory log only."
            return None
        df = self.history() if df is None else df
        try:
            remote_text, sha = self._remote()
            if remote_text:
                remote = pd.read_csv(pd.io.common.StringIO(remote_text))
                merged = pd.concat([remote, df], ignore_index=True)
                merged = merged.drop_duplicates(subset=["timestamp", "symbol"], keep="last")
            else:
                merged = df
            for col in CSV_COLUMNS:
                if col not in merged.columns:
                    merged[col] = ""
            merged = merged[CSV_COLUMNS]
            settled = merged[merged["status"].isin(["WIN", "LOSS"])]
            wins = int((settled["status"] == "WIN").sum())
            rate = (wins / len(settled) * 100) if len(settled) else 0.0
            message = (
                f"chore(aqme): signals_log.csv · {len(merged)} rows · "
                f"win rate {rate:.1f}% · {datetime.now(timezone.utc).strftime('%d-%b %H:%M UTC')}"
            )
            body = {
                "message": message,
                "content": base64.b64encode(merged.to_csv(index=False).encode()).decode(),
                "branch": self.branch,
            }
            if sha:
                body["sha"] = sha
            url = f"https://api.github.com/repos/{self.repo}/contents/{self.csv_path}"
            r = requests.put(url, headers=self._headers(), json=body, timeout=25)
            r.raise_for_status()
            self.last_commit = r.json()["commit"]["sha"][:7]
            self.error = None
            return self.last_commit
        except Exception as exc:  # noqa: BLE001
            self.error = str(exc)
            return None


# ------------------------------------------------------------- self-learning
def evaluate_open(hist: pd.DataFrame, ltp: Callable[[str], float]) -> pd.DataFrame:
    """Mark OPEN rows WIN/LOSS when live LTP crosses target1 or the stop."""
    if hist.empty:
        return hist
    out = hist.copy()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    for i, row in out.iterrows():
        if str(row.get("status", "OPEN")).upper() != "OPEN":
            continue
        try:
            price = float(ltp(str(row["symbol"])))
        except Exception:
            continue
        entry = float(row["entry"])
        t1 = float(row["target1"])
        sl = float(row["stop_loss"])
        bull = str(row["direction"]).upper() == "BULLISH"
        if bull and price >= t1:
            out.at[i, "status"], out.at[i, "settled_at"] = "WIN", now
        elif bull and price <= sl:
            out.at[i, "status"], out.at[i, "settled_at"] = "LOSS", now
        elif (not bull) and price <= t1:
            out.at[i, "status"], out.at[i, "settled_at"] = "WIN", now
        elif (not bull) and price >= sl:
            out.at[i, "status"], out.at[i, "settled_at"] = "LOSS", now
    return out


def adaptive_weights(hist: pd.DataFrame, priors: Optional[Dict[str, float]] = None) -> Dict[str, float]:
    """
    WIN zyada → weight up, LOSS zyada → weight down (clipped 0.5x – 1.6x).
    `priors` lets the headless 5-year optimizer seed the loop so the engine
    keeps learning from backtests WITHOUT ever showing them in the UI.
    """
    weights: Dict[str, float] = {}
    formulas = list(hist["formula"].unique()) if (hist is not None and not hist.empty) else []
    if priors:
        formulas = list(set(formulas) | set(priors.keys()))
    for f in formulas:
        base = (priors or {}).get(str(f), 1.0)
        if hist is None or hist.empty:
            weights[str(f)] = round(float(base), 3)
            continue
        sub = hist[hist["formula"] == f]
        settled = sub[sub["status"].isin(["WIN", "LOSS"])]
        if settled.empty:
            weights[str(f)] = round(float(base), 3)
            continue
        wr = (settled["status"] == "WIN").mean()
        weights[str(f)] = round(float(min(1.6, max(0.5, base * (0.5 + wr)))), 3)
    return weights


def confidence_with_weights(conf: float, formula: str, weights: Dict[str, float]) -> int:
    mult = float(weights.get(str(formula), 1.0))
    return int(max(40, min(97, round(float(conf) * mult))))
