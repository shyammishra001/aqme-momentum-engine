# AlphaPulse India — Streamlit Cloud deployment (README)

**AlphaPulse India: 5-Year Backtested Quant & Self-Learning Signal Engine**

## 1. Files in this folder

| file | purpose |
|---|---|
| `app.py` | Streamlit UI — 4 tabs: Live Signals, 5-Year Backtest Lab, Self-Learning & GitHub Logs, Deep-Dive Chart |
| `backtester.py` | 5-year rule backtester: Win Rate, Risk:Reward, Max Drawdown, Profit Factor + 65% gate |
| `github_logger.py` | PyGithub `signals_log.csv` commits, WIN/LOSS evaluator, adaptive rule weights |
| `requirements.txt` | pinned dependency list |
| `.streamlit/secrets.toml` | secrets template (GITHUB_TOKEN, GITHUB_REPO, IND_TOKEN) |

## 2. Local run

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
mkdir -p .streamlit && cp secrets.toml .streamlit/secrets.toml   # then edit values
streamlit run app.py
```

## 3. Deploy on Streamlit Community Cloud

1. Push these files to a GitHub repository (keep `.streamlit/secrets.toml` **out** of git).
2. Go to share.streamlit.io → **New app** → select repo, branch `main`, main file `app.py`.
3. **App settings → Secrets** → paste the contents of `secrets.toml`.
4. Deploy. The app seeds `signals_log.csv` in the same repo on the first generated signal.

## 4. Secrets format (exact)

```toml
GITHUB_TOKEN = "ghp_..."            # repo scope
GITHUB_REPO  = "username/alphapulse-india"
GITHUB_BRANCH = "main"
SIGNALS_CSV_PATH = "signals_log.csv"
IND_TOKEN = ""                      # blank → yfinance / nsepython fallback
MIN_WIN_RATE = 0.65
```

## 5. Notes

- Rule 1's 15-minute opening range is proxied by the prior day's high/low on the
  5-year daily backtest (yfinance does not serve 5 years of 10-minute bars); the
  live scanner uses true 10/15-minute candles.
- Rules are only pushed to the live engine when historical Win Rate > 65%.
- Nothing here is investment advice — research/education only.
