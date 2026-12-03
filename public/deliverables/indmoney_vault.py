"""
INDmoney daily code vault
=========================
User requirement (03-Dec-2026):
  * The INDmoney secret code is entered ONCE, on the first app open of the day.
  * It stays valid for that whole day (until midnight IST) and is then dropped.
  * It is NEVER uploaded anywhere: not to GitHub, not to signals_log.csv,
    not to Telegram messages, not to logs, not to Streamlit Cloud secrets.

Storage design:
  1. `st.session_state`  -> survives every rerun inside the live session.
  2. A LOCAL ephemeral file `.indmoney_token.json` (chmod 600, gitignored)
     -> survives Streamlit reruns/instance restarts on the SAME day.
     On Streamlit Cloud the filesystem is ephemeral by design, so a redeploy
     simply asks for the code again — which is exactly the "once per day"
     behaviour the user asked for.
  3. Optional env / secrets fallback `IND_TOKEN` for headless CI runs; the UI
     always labels the source so the user knows where the code came from.

The file only ever lives next to app.py inside the runtime container and is
listed in `.gitignore`, so `git add .` can never pick it up.
"""
from __future__ import annotations

import json
import os
import stat
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple

IST = timezone(timedelta(hours=5, minutes=30))
VAULT_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".indmoney_token.json")
DEFAULT_BASE_URL = "https://api.indmoney.com"


def _today() -> str:
    return datetime.now(IST).date().isoformat()


def _env_token() -> str:
    try:
        import streamlit as st  # local import: module stays Streamlit-free for tests

        if "IND_TOKEN" in st.secrets:
            return str(st.secrets["IND_TOKEN"])
    except Exception:
        pass
    return os.environ.get("IND_TOKEN", "")


def _read_file() -> Tuple[str, str]:
    """Return (token, saved_date) from the ephemeral vault file."""
    try:
        with open(VAULT_PATH, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return str(data.get("token", "")), str(data.get("date", ""))
    except Exception:
        return "", ""


def load() -> Tuple[str, str]:
    """
    Returns (token, source). source is one of:
      "session" | "daily-vault" | "env" | "" (no valid code today)
    """
    try:
        import streamlit as st

        if st.session_state.get("ind_token_date") == _today() and st.session_state.get("ind_token"):
            return str(st.session_state["ind_token"]), "session"
    except Exception:
        pass

    token, saved = _read_file()
    if token and saved == _today():
        try:
            import streamlit as st

            st.session_state["ind_token"] = token
            st.session_state["ind_token_date"] = saved
        except Exception:
            pass
        return token, "daily-vault"

    env = _env_token()
    if env:
        return env, "env"
    return "", ""


def save(token: str) -> bool:
    """Store the code for today only. Returns True on success."""
    token = (token or "").strip()
    if not token:
        return False
    today = _today()
    try:
        import streamlit as st

        st.session_state["ind_token"] = token
        st.session_state["ind_token_date"] = today
    except Exception:
        pass
    try:
        tmp = VAULT_PATH + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump({"token": token, "date": today, "saved_at": datetime.now(IST).isoformat(timespec="seconds")}, fh)
        os.chmod(tmp, stat.S_IRUSR | stat.S_IWUSR)  # 600 — owner only
        os.replace(tmp, VAULT_PATH)
        return True
    except Exception:
        # even if the filesystem is read-only the session copy still works
        return True


def clear() -> None:
    try:
        import streamlit as st

        st.session_state.pop("ind_token", None)
        st.session_state.pop("ind_token_date", None)
    except Exception:
        pass
    try:
        if os.path.exists(VAULT_PATH):
            os.remove(VAULT_PATH)
    except Exception:
        pass


def status() -> dict:
    token, source = load()
    return {
        "active": bool(token),
        "source": source,
        "date": _today(),
        "message": (
            f"INDmoney code active for today ({_today()}), source: {source}. "
            "Stored in memory + ephemeral local file only — never uploaded."
            if token
            else "No INDmoney code for today yet — engine will use the free yfinance chain."
        ),
    }


# ------------------------------------------------------------------ feed
def candles(symbol: str, interval: str = "15m", period: str = "5d") -> Optional[object]:
    """
    Best-effort INDmoney 15-minute candles using TODAY's code.
    Returns a DataFrame or None — the caller falls back to yfinance/nsepython.
    Never raises, never logs the token.
    """
    token, _ = load()
    if not token:
        return None
    try:
        import pandas as pd
        import requests

        base = os.environ.get("IND_MONEY_BASE_URL", DEFAULT_BASE_URL)
        r = requests.get(
            f"{base}/v1/chart/{symbol}",
            params={"interval": interval, "period": period},
            headers={"Authorization": f"Bearer {token}", "User-Agent": "AlphaPulse/2.0"},
            timeout=8,
        )
        if not r.ok:
            return None
        payload = r.json()
        rows = payload.get("candles") or payload.get("data", {}).get("candles")
        if not rows:
            return None
        df = pd.DataFrame(rows, columns=["ts", "open", "high", "low", "close", "volume"][: len(rows[0])])
        df["ts"] = pd.to_datetime(df["ts"], unit="s", utc=True)
        return df.set_index("ts").astype(float)
    except Exception:
        return None
