"""
AQME I/O layer — Telegram instant push + GitHub CSV auto-logger.

Both integrations are 100% free:
  * Telegram Bot API (https://api.telegram.org) — no cost, no limits worth worrying about.
  * GitHub Contents API via PyGithub (falls back to plain REST if PyGithub is absent).
"""
from __future__ import annotations

import base64
import io
import json
import os
from datetime import datetime
from typing import Dict, Iterable, List, Optional

import pandas as pd
import requests

try:
    from github import Github, GithubException  # PyGithub
except Exception:  # pragma: no cover
    Github = None
    GithubException = Exception

CSV_COLUMNS = [
    "id", "created_at_ist", "market_time", "session_day", "symbol", "instrument", "sector",
    "instrument_type", "direction", "call", "entry", "target", "stop_loss", "horizon_min",
    "risk_reward", "change_5min_pct", "change_10min_pct", "volume_surge_x", "vwap", "rsi_14",
    "rsi_zone", "score", "grade", "catalyst_type", "catalyst_label", "catalyst_confidence",
    "hypothesis", "risk_note", "status", "outcome", "outcome_pct", "telegram_sent",
    "github_commit", "adaptive_weights",
]


# --------------------------------------------------------------------------- #
# TELEGRAM
# --------------------------------------------------------------------------- #
def verify_bot(token: str) -> dict:
    if not token:
        return {"ok": False, "error": "No bot token supplied."}
    try:
        r = requests.get(f"https://api.telegram.org/bot{token}/getMe", timeout=10)
        data = r.json()
        if not data.get("ok"):
            return {"ok": False, "error": data.get("description", f"HTTP {r.status_code}")}
        return {"ok": True, "username": data["result"].get("username")}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def send_telegram(token: str, chat_id: str, html: str) -> dict:
    """Push an HTML-formatted alert to a chat / group / channel."""
    if not token or not chat_id:
        return {"ok": False, "error": "Telegram bot token / chat id not configured."}
    try:
        r = requests.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json={"chat_id": chat_id, "text": html, "parse_mode": "HTML", "disable_web_page_preview": True},
            timeout=12,
        )
        data = r.json()
        if not data.get("ok"):
            return {"ok": False, "error": data.get("description", f"HTTP {r.status_code}")}
        return {"ok": True, "message_id": data["result"].get("message_id")}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def format_signal_message(sig: dict) -> str:
    """Exact direction + target + reason, formatted for a phone screen."""
    direction = "🟢 <b>CALL / BUY</b>" if sig["direction"] == "LONG" else "🔴 <b>PUT / SELL</b>"
    lines = [
        f"⚡ <b>AQME MOMENTUM SIGNAL</b> · Grade {sig['grade']} ({sig['score']:.1f}/100)",
        "",
        direction,
        f"<b>{sig['symbol']}</b> — {sig['instrument']}",
        f"🏷 {sig['sector']} · {sig['instrument_type']}",
        f"🕒 {sig['market_time']} IST · {sig['session_day']}",
        "",
        f"💰 Entry: <code>{sig['entry']}</code>",
        f"🎯 Target: <code>{sig['target']}</code>",
        f"🛑 Stop loss: <code>{sig['stop_loss']}</code>",
        f"⏱ Horizon: {sig['horizon_min']} min · R:R {sig['risk_reward']}",
        "",
        f"📊 5-min move: <b>{sig['change_5min_pct']:+.2f}%</b> · 10-min: {sig['change_10min_pct']:+.2f}%",
        f"📦 Volume surge: <b>{sig['volume_surge_x']:.2f}x</b> average",
        f"📈 VWAP: {sig['vwap']} ({'ABOVE' if sig['entry'] >= sig['vwap'] else 'BELOW'}) · RSI: {sig['rsi_14']}",
        "",
        f"🧠 <b>Why did it move?</b> {sig['catalyst_label']} ({sig['catalyst_confidence']:.0f}% confidence)",
        sig["hypothesis"],
        "",
        "🔎 Evidence:",
    ]
    lines += [f"• {e}" for e in list(sig.get("evidence", []))[:4]]
    lines += ["", f"⚠️ {sig.get('risk_note', 'Respect the system stop.')}", f"📁 Source: {sig.get('source', '—')}", ""]
    lines.append("<i>Autonomous Quant &amp; Telegram Momentum Engine · self-learning · educational use only.</i>")
    return "\n".join(lines)


# --------------------------------------------------------------------------- #
# CSV SERIALISATION
# --------------------------------------------------------------------------- #
def _rsi_zone(value: float) -> str:
    return "OVERBOUGHT" if value >= 80 else "MOMENTUM" if value >= 60 else "NEUTRAL" if value >= 40 else "OVERSOLD"


def signals_to_dataframe(signals: Iterable[dict], weights: Optional[Dict[str, float]] = None) -> pd.DataFrame:
    rows = []
    for s in signals:
        rows.append(
            {
                "id": s.get("id"),
                "created_at_ist": s.get("created_at_ist"),
                "market_time": s.get("market_time"),
                "session_day": s.get("session_day"),
                "symbol": s.get("symbol"),
                "instrument": s.get("instrument"),
                "sector": s.get("sector"),
                "instrument_type": s.get("instrument_type"),
                "direction": s.get("direction"),
                "call": s.get("call"),
                "entry": s.get("entry"),
                "target": s.get("target"),
                "stop_loss": s.get("stop_loss"),
                "horizon_min": s.get("horizon_min"),
                "risk_reward": s.get("risk_reward"),
                "change_5min_pct": s.get("change_5min_pct"),
                "change_10min_pct": s.get("change_10min_pct"),
                "volume_surge_x": s.get("volume_surge_x"),
                "vwap": s.get("vwap"),
                "rsi_14": s.get("rsi_14"),
                "rsi_zone": _rsi_zone(float(s.get("rsi_14") or 50)),
                "score": s.get("score"),
                "grade": s.get("grade"),
                "catalyst_type": s.get("catalyst_type"),
                "catalyst_label": s.get("catalyst_label"),
                "catalyst_confidence": s.get("catalyst_confidence"),
                "hypothesis": s.get("hypothesis"),
                "risk_note": s.get("risk_note"),
                "status": s.get("status", "OPEN"),
                "outcome": s.get("outcome", ""),
                "outcome_pct": s.get("outcome_pct", ""),
                "telegram_sent": "yes" if s.get("telegram_sent") else "no",
                "github_commit": s.get("github_commit", ""),
                "adaptive_weights": json.dumps(weights or s.get("weights") or {}),
            }
        )
    df = pd.DataFrame(rows, columns=CSV_COLUMNS)
    return df


def merge_csv(remote_text: Optional[str], local_df: pd.DataFrame) -> pd.DataFrame:
    """Union of the remote GitHub copy and local rows, de-duplicated by id+symbol."""
    if not remote_text or not remote_text.strip():
        return local_df
    try:
        remote = pd.read_csv(io.StringIO(remote_text))
    except Exception:
        return local_df
    remote["id"] = pd.to_numeric(remote.get("id"), errors="coerce")
    local = local_df.copy()
    local["id"] = pd.to_numeric(local["id"], errors="coerce")
    combined = pd.concat([remote, local], ignore_index=True)
    combined = combined.drop_duplicates(subset=["id", "symbol"], keep="last")
    for col in CSV_COLUMNS:
        if col not in combined.columns:
            combined[col] = ""
    return combined[CSV_COLUMNS].sort_values("id", na_position="first")


# --------------------------------------------------------------------------- #
# GITHUB AUTO-LOGGER
# --------------------------------------------------------------------------- #
class GithubLogger:
    """Commits signals_log.csv into your own repo so the app never loses memory."""

    def __init__(self, token: str, repo_full_name: str, branch: str = "main", path: str = "signals_log.csv"):
        self.token = (token or "").strip()
        self.repo_full_name = (repo_full_name or "").strip()
        self.branch = (branch or "main").strip()
        self.path = (path or "signals_log.csv").strip().lstrip("/")
        self._gh = None
        self._repo = None

    @property
    def enabled(self) -> bool:
        return bool(self.token and "/" in self.repo_full_name)

    def _client(self):
        if Github is None:
            return None
        if self._gh is None:
            self._gh = Github(self.token)
            self._repo = self._gh.get_repo(self.repo_full_name)
        return self._repo

    # ---------------- PyGithub path ----------------
    def _read_pygithub(self) -> tuple:
        repo = self._client()
        try:
            content = repo.get_contents(self.path, ref=self.branch)
            return content.decoded_content.decode("utf-8"), content.sha
        except GithubException as exc:
            if getattr(exc, "status", None) == 404:
                return None, None
            raise

    def _write_pygithub(self, text: str, message: str, sha: Optional[str]) -> str:
        repo = self._client()
        payload = text.encode("utf-8")
        if sha:
            res = repo.update_file(self.path, message, payload, sha, branch=self.branch)
        else:
            res = repo.create_file(self.path, message, payload, branch=self.branch)
        return res["commit"].sha

    # ---------------- REST fallback ----------------
    def _headers(self) -> dict:
        return {
            "Authorization": f"Bearer {self.token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }

    def _read_rest(self) -> tuple:
        url = f"https://api.github.com/repos/{self.repo_full_name}/contents/{self.path}?ref={self.branch}"
        r = requests.get(url, headers=self._headers(), timeout=20)
        if r.status_code == 404:
            return None, None
        r.raise_for_status()
        data = r.json()
        return base64.b64decode(data["content"]).decode("utf-8"), data["sha"]

    def _write_rest(self, text: str, message: str, sha: Optional[str]) -> str:
        url = f"https://api.github.com/repos/{self.repo_full_name}/contents/{self.path}"
        body = {"message": message, "content": base64.b64encode(text.encode("utf-8")).decode(), "branch": self.branch}
        if sha:
            body["sha"] = sha
        r = requests.put(url, headers=self._headers(), json=body, timeout=25)
        r.raise_for_status()
        return r.json()["commit"]["sha"]

    # ---------------- public API ----------------
    def read(self) -> tuple:
        if not self.enabled:
            return None, None
        try:
            if Github is not None:
                return self._read_pygithub()
            return self._read_rest()
        except Exception:
            try:
                return self._read_rest()
            except Exception:
                return None, None

    def commit(self, df: pd.DataFrame, extra_note: str = "") -> dict:
        if not self.enabled:
            return {"ok": False, "error": "GitHub token / repo not configured."}
        remote_text, sha = self.read()
        merged = merge_csv(remote_text, df)
        text = merged.to_csv(index=False)
        wins = int((merged["outcome"] == "WIN").sum()) if "outcome" in merged else 0
        decided = int(merged["outcome"].isin(["WIN", "LOSS", "SCRATCH"]).sum()) if "outcome" in merged else 0
        rate = (wins / decided * 100) if decided else 0.0
        message = (
            f"chore(aqme): sync signals_log.csv · {len(merged)} rows · "
            f"win rate {rate:.1f}%{(' · ' + extra_note) if extra_note else ''}"
        )
        try:
            commit_sha = self._write_pygithub(text, message, sha) if Github is not None else self._write_rest(text, message, sha)
        except Exception:
            try:
                commit_sha = self._write_rest(text, message, sha)
            except Exception as exc:
                return {"ok": False, "error": str(exc)}
        return {"ok": True, "sha": commit_sha, "rows": len(merged), "message": message}

    def commits(self, limit: int = 12) -> List[dict]:
        if not self.enabled:
            return []
        try:
            url = (
                f"https://api.github.com/repos/{self.repo_full_name}/commits"
                f"?path={self.path}&sha={self.branch}&per_page={limit}"
            )
            r = requests.get(url, headers=self._headers(), timeout=20)
            if not r.ok:
                return []
            return [
                {
                    "sha": c["sha"][:7],
                    "message": c["commit"]["message"].split("\n")[0],
                    "date": c["commit"]["author"]["date"],
                    "url": c["html_url"],
                }
                for c in r.json()
            ]
        except Exception:
            return []


def logger_from_env_or_session(session) -> GithubLogger:
    token = session.get("github_token") or os.getenv("GITHUB_TOKEN") or os.getenv("GH_TOKEN") or ""
    repo = session.get("github_repo") or os.getenv("GITHUB_REPO") or ""
    branch = session.get("github_branch") or os.getenv("GITHUB_BRANCH") or "main"
    path = session.get("github_path") or "signals_log.csv"
    return GithubLogger(token, repo, branch, path)
