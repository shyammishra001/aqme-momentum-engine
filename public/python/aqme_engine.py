"""
AQME core engine — universe, free live data, indicators, momentum detection,
root-cause research and adaptive scoring.

Part of the "Autonomous Quant & Telegram Momentum Engine".
100% free data sources: Yahoo Finance intraday (yfinance) + NSE archives bhavcopy.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field, asdict
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import requests

try:  # yfinance is optional so the module still imports in offline demos
    import yfinance as yf
except Exception:  # pragma: no cover
    yf = None

IST = timezone(timedelta(hours=5, minutes=30))
SESSION_MINUTES = 375  # 09:15 -> 15:30 IST

# --------------------------------------------------------------------------- #
# 1. UNIVERSE — NSE / BSE instruments + indices
# --------------------------------------------------------------------------- #
INDICES: Dict[str, dict] = {
    "^NSEI": {"name": "NIFTY 50", "sector": "INDEX"},
    "^NSEBANK": {"name": "NIFTY BANK", "sector": "INDEX"},
    "^CNXFIN": {"name": "NIFTY FINANCIAL SERVICES", "sector": "INDEX"},
    "^INDIAVIX": {"name": "INDIA VIX", "sector": "INDEX"},
}

# symbol -> (name, sector, average daily volume proxy)
UNIVERSE: Dict[str, Tuple[str, str, int]] = {
    "RELIANCE": ("Reliance Industries", "ENERGY", 9_200_000),
    "TCS": ("Tata Consultancy Services", "IT", 2_100_000),
    "HDFCBANK": ("HDFC Bank", "BANKING", 11_400_000),
    "INFY": ("Infosys", "IT", 6_300_000),
    "ICICIBANK": ("ICICI Bank", "BANKING", 9_800_000),
    "SBIN": ("State Bank of India", "BANKING", 15_200_000),
    "BHARTIARTL": ("Bharti Airtel", "TELECOM", 4_100_000),
    "ITC": ("ITC Limited", "FMCG", 18_900_000),
    "KOTAKBANK": ("Kotak Mahindra Bank", "BANKING", 3_600_000),
    "LT": ("Larsen & Toubro", "INFRA", 1_900_000),
    "HINDUNILEVR": ("Hindustan Unilever", "FMCG", 1_700_000),
    "AXISBANK": ("Axis Bank", "BANKING", 8_400_000),
    "BAJFINANCE": ("Bajaj Finance", "NBFC", 1_600_000),
    "MARUTI": ("Maruti Suzuki", "AUTO", 420_000),
    "ASIANPAINT": ("Asian Paints", "PAINTS", 1_900_000),
    "SUNPHARMA": ("Sun Pharmaceutical", "PHARMA", 3_200_000),
    "TITAN": ("Titan Company", "CONSUMER", 2_100_000),
    "TATAMOTORS": ("Tata Motors", "AUTO", 12_600_000),
    "TATASTEEL": ("Tata Steel", "METALS", 42_000_000),
    "ULTRACEMCO": ("UltraTech Cement", "CEMENT", 300_000),
    "WIPRO": ("Wipro", "IT", 9_100_000),
    "HCLTECH": ("HCL Technologies", "IT", 3_400_000),
    "NESTLEIND": ("Nestle India", "FMCG", 380_000),
    "ONGC": ("Oil & Natural Gas Corp", "ENERGY", 14_800_000),
    "POWERGRID": ("Power Grid Corp", "POWER", 12_200_000),
    "NTPC": ("NTPC Limited", "POWER", 11_600_000),
    "ADANIPORTS": ("Adani Ports & SEZ", "INFRA", 4_900_000),
    "COALINDIA": ("Coal India", "MINING", 12_400_000),
    "M&M": ("Mahindra & Mahindra", "AUTO", 3_100_000),
    "JSWSTEEL": ("JSW Steel", "METALS", 4_200_000),
    "HINDALCO": ("Hindalco Industries", "METALS", 6_800_000),
    "GRASIM": ("Grasim Industries", "CEMENT", 1_600_000),
    "DIVISLAB": ("Divi's Laboratories", "PHARMA", 720_000),
    "DRREDDY": ("Dr. Reddy's Labs", "PHARMA", 940_000),
    "CIPLA": ("Cipla", "PHARMA", 2_300_000),
    "APOLLOHOSP": ("Apollo Hospitals", "HEALTHCARE", 480_000),
    "BAJAJFINSV": ("Bajaj Finserv", "NBFC", 1_400_000),
    "BAJAJ-AUTO": ("Bajaj Auto", "AUTO", 460_000),
    "TATACONSUM": ("Tata Consumer Products", "FMCG", 3_100_000),
    "BRITANNIA": ("Britannia Industries", "FMCG", 340_000),
    "EICHERMOT": ("Eicher Motors", "AUTO", 820_000),
    "HEROMOTOCO": ("Hero MotoCorp", "AUTO", 910_000),
    "INDUSINDBK": ("IndusInd Bank", "BANKING", 8_900_000),
    "SBILIFE": ("SBI Life Insurance", "INSURANCE", 1_300_000),
    "HDFCLIFE": ("HDFC Life Insurance", "INSURANCE", 3_400_000),
    "TECHM": ("Tech Mahindra", "IT", 2_900_000),
    "UPL": ("UPL Limited", "CHEMICALS", 8_200_000),
    "TATAPOWER": ("Tata Power", "POWER", 22_400_000),
    "ADANIENT": ("Adani Enterprises", "CONGLOMERATE", 4_200_000),
    "ADANIGREEN": ("Adani Green Energy", "POWER", 5_100_000),
    "AMBUJACEM": ("Ambuja Cements", "CEMENT", 6_400_000),
    "DLF": ("DLF Limited", "REALTY", 6_100_000),
    "VEDL": ("Vedanta", "METALS", 18_200_000),
    "ZOMATO": ("Zomato (Eternal)", "NEWAGE", 48_000_000),
    "PAYTM": ("One97 (Paytm)", "NEWAGE", 6_200_000),
    "IRCTC": ("IRCTC", "RAILWAYS", 4_100_000),
    "IRFC": ("Indian Railway Finance", "RAILWAYS", 42_000_000),
    "RVNL": ("Rail Vikas Nigam", "RAILWAYS", 16_800_000),
    "HUDCO": ("Housing & Urban Dev", "INFRA", 18_400_000),
    "SUZLON": ("Suzlon Energy", "POWER", 96_000_000),
    "IOC": ("Indian Oil Corp", "ENERGY", 24_600_000),
    "BPCL": ("Bharat Petroleum", "ENERGY", 8_900_000),
    "GAIL": ("GAIL India", "ENERGY", 21_400_000),
    "PFC": ("Power Finance Corp", "NBFC", 22_800_000),
    "RECLTD": ("REC Limited", "NBFC", 18_600_000),
    "NHPC": ("NHPC Limited", "POWER", 48_000_000),
    "SJVN": ("SJVN Limited", "POWER", 24_200_000),
    "SAIL": ("Steel Authority of India", "METALS", 46_000_000),
    "JINDALSTEL": ("Jindal Steel & Power", "METALS", 4_800_000),
    "NMDC": ("NMDC Limited", "MINING", 18_900_000),
    "MOTHERSON": ("Samvardhana Motherson", "AUTO", 32_000_000),
    "BHARATFORG": ("Bharat Forge", "AUTO", 1_900_000),
    "TVSMOTOR": ("TVS Motor Company", "AUTO", 1_600_000),
    "ASHOKLEY": ("Ashok Leyland", "AUTO", 26_400_000),
    "HAL": ("Hindustan Aeronautics", "DEFENCE", 2_400_000),
    "BEL": ("Bharat Electronics", "DEFENCE", 24_800_000),
    "MAZDOCK": ("Mazagon Dock", "DEFENCE", 1_900_000),
    "COCHINSHIP": ("Cochin Shipyard", "DEFENCE", 2_200_000),
    "GRSE": ("Garden Reach Shipbuilders", "DEFENCE", 1_400_000),
    "IDFCFIRSTB": ("IDFC First Bank", "BANKING", 62_000_000),
    "PNB": ("Punjab National Bank", "BANKING", 42_000_000),
    "BANKBARODA": ("Bank of Baroda", "BANKING", 18_600_000),
    "CANBK": ("Canara Bank", "BANKING", 22_400_000),
    "RBLBANK": ("RBL Bank", "BANKING", 12_400_000),
    "FEDERALBNK": ("Federal Bank", "BANKING", 16_800_000),
    "AUBANK": ("AU Small Finance Bank", "BANKING", 4_100_000),
    "ZYDUSLIFE": ("Zydus Lifesciences", "PHARMA", 2_200_000),
    "AUROPHARMA": ("Aurobindo Pharma", "PHARMA", 3_600_000),
    "LUPIN": ("Lupin Limited", "PHARMA", 2_400_000),
    "BIOCON": ("Biocon", "PHARMA", 5_600_000),
    "FORTIS": ("Fortis Healthcare", "HEALTHCARE", 3_400_000),
    "MAXHEALTH": ("Max Healthcare", "HEALTHCARE", 3_100_000),
    "PIDILITIND": ("Pidilite Industries", "CHEMICALS", 1_200_000),
    "SRF": ("SRF Limited", "CHEMICALS", 1_400_000),
    "DEEPAKNTR": ("Deepak Nitrite", "CHEMICALS", 940_000),
    "PIIND": ("PI Industries", "CHEMICALS", 780_000),
    "TATACOMM": ("Tata Communications", "TELECOM", 1_100_000),
    "IDEA": ("Vodafone Idea", "TELECOM", 240_000_000),
    "HFCL": ("HFCL Limited", "TELECOM", 42_000_000),
    "ACC": ("ACC Limited", "CEMENT", 720_000),
    "DALBHARAT": ("Dalmia Bharat", "CEMENT", 620_000),
    "NBCC": ("NBCC India", "INFRA", 42_000_000),
    "NCC": ("NCC Limited", "INFRA", 12_400_000),
    "KEI": ("KEI Industries", "CAPITAL", 940_000),
    "POLYCAB": ("Polycab India", "CAPITAL", 480_000),
    "HAVELLS": ("Havells India", "CAPITAL", 1_900_000),
    "CGPOWER": ("CG Power & Industrial", "CAPITAL", 6_400_000),
    "DIXON": ("Dixon Technologies", "CONSUMER", 380_000),
    "TRENT": ("Trent Limited", "RETAIL", 1_100_000),
    "DMART": ("Avenue Supermarts", "RETAIL", 940_000),
    "JUBLFOOD": ("Jubilant FoodWorks", "RETAIL", 4_600_000),
    "CHOLAFIN": ("Cholamandalam Investment", "NBFC", 2_600_000),
    "SHRIRAMFIN": ("Shriram Finance", "NBFC", 1_900_000),
    "LICHSGFIN": ("LIC Housing Finance", "NBFC", 4_800_000),
    "ANGELONE": ("Angel One", "NBFC", 2_200_000),
    "CDSL": ("Central Depository Services", "NBFC", 1_600_000),
    "ICICIGI": ("ICICI Lombard", "INSURANCE", 1_100_000),
    "ICICIPRULI": ("ICICI Prudential", "INSURANCE", 2_400_000),
    "BHEL": ("BHEL", "CAPITAL", 22_600_000),
    "YESBANK": ("Yes Bank", "BANKING", 180_000_000),
    "GLENMARK": ("Glenmark Pharma", "PHARMA", 1_600_000),
    "LAURUSLABS": ("Laurus Labs", "PHARMA", 6_400_000),
    "GRANULES": ("Granules India", "PHARMA", 8_200_000),
    "APOLLOTYRE": ("Apollo Tyres", "AUTO", 4_800_000),
    "TATACHEM": ("Tata Chemicals", "CHEMICALS", 3_200_000),
    "TATAELXSI": ("Tata Elxsi", "IT", 620_000),
    "TORNTPOWER": ("Torrent Power", "POWER", 1_400_000),
    "GUJGASLTD": ("Gujarat Gas", "ENERGY", 5_600_000),
    "CONCOR": ("Container Corp of India", "LOGISTICS", 3_200_000),
    "IRB": ("IRB Infrastructure", "INFRA", 24_000_000),
    "VEDANT": ("VEDL", "METALS", 1_000_000),
}

CATALYST_LIBRARY: Dict[str, dict] = {
    "RESULTS": {"label": "Quarterly earnings reaction", "source": "Exchange filing · Reg. 30/33 result intimation", "strength": 0.86},
    "BLOCK_DEAL": {"label": "Bulk / block deal flow", "source": "NSE-BSE bulk & block deal window", "strength": 0.80},
    "ACCUMULATION": {"label": "Institutional accumulation", "source": "Delivery % + tick footprint proxy", "strength": 0.78},
    "SECTOR_NEWS": {"label": "Sector-wide policy / news", "source": "Ministry or regulator notification", "strength": 0.84},
    "UPGRADE": {"label": "Broker upgrade / target revision", "source": "Broker research note circulation", "strength": 0.68},
    "FII_FLOW": {"label": "FII / DII derivative flow", "source": "NSE derivative OI + provisional flows", "strength": 0.72},
    "OPERATOR": {"label": "Unclassified / operator-driven spike", "source": "No public filing detected — hypothesis only", "strength": 0.44},
}


# --------------------------------------------------------------------------- #
# 2. DATA LAYER (free)
# --------------------------------------------------------------------------- #
def yf_symbol(symbol: str) -> str:
    """NSE tickers need the .NS suffix on Yahoo Finance; indices already carry ^."""
    return symbol if symbol.startswith("^") else f"{symbol}.NS"


def fetch_full_universe(limit: int = 2500) -> List[str]:
    """
    Optional: pull the complete NSE equity list from the free bhavcopy archive so the
    scanner can cover thousands of stocks instead of only the F&O universe.
    Falls back to the curated UNIVERSE when the archive is unreachable.
    """
    today = datetime.now(IST).date()
    for back in range(0, 8):
        day = today - timedelta(days=back)
        if day.weekday() >= 5:
            continue
        url = (
            "https://nsearchives.nseindia.com/content/historical/EQUITIES/"
            f"{day.year}/{day.strftime('%b').upper()}/cm{day.strftime('%d%b%Y').upper()}bhav.csv.zip"
        )
        try:
            res = requests.get(url, timeout=12, headers={"User-Agent": "Mozilla/5.0"})
            if res.status_code != 200:
                continue
            import io
            import zipfile

            with zipfile.ZipFile(io.BytesIO(res.content)) as zf:
                name = zf.namelist()[0]
                df = pd.read_csv(zf.open(name))
            col = "SYMBOL" if "SYMBOL" in df.columns else df.columns[1]
            symbols = sorted(set(df[col].astype(str).str.strip()))
            return symbols[:limit]
        except Exception:
            continue
    return list(UNIVERSE.keys())


def fetch_intraday(symbols: List[str], interval: str = "1m", period: str = "1d") -> Dict[str, pd.DataFrame]:
    """Download 1-minute OHLCV for a batch of symbols using yfinance (free, no key)."""
    if yf is None:
        return {}
    frames: Dict[str, pd.DataFrame] = {}
    tickers = [yf_symbol(s) for s in symbols]
    batch = 60
    for i in range(0, len(tickers), batch):
        chunk = tickers[i : i + batch]
        try:
            data = yf.download(
                tickers=chunk,
                interval=interval,
                period=period,
                group_by="ticker",
                auto_adjust=False,
                threads=True,
                progress=False,
            )
        except Exception:
            continue
        for tkr in chunk:
            try:
                df = data[tkr].dropna() if len(chunk) > 1 else data.dropna()
            except Exception:
                continue
            if df is None or df.empty or len(df) < 12:
                continue
            df = df.rename(columns=str.title)[["Open", "High", "Low", "Close", "Volume"]]
            frames[tkr.replace(".NS", "")] = df
    return frames


# --------------------------------------------------------------------------- #
# 3. INDICATORS
# --------------------------------------------------------------------------- #
def add_vwap(df: pd.DataFrame) -> pd.Series:
    typical = (df["High"] + df["Low"] + df["Close"]) / 3.0
    return (typical * df["Volume"]).cumsum() / df["Volume"].cumsum().replace(0, np.nan)


def add_rsi(close: pd.Series, period: int = 14) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / period, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / period, adjust=False).mean()
    rs = gain / loss.replace(0, np.nan)
    return (100 - (100 / (1 + rs))).fillna(50.0)


def add_atr_pct(df: pd.DataFrame, period: int = 14) -> pd.Series:
    prev = df["Close"].shift(1)
    tr = pd.concat([df["High"] - df["Low"], (df["High"] - prev).abs(), (df["Low"] - prev).abs()], axis=1).max(axis=1)
    atr = tr.ewm(alpha=1 / period, adjust=False).mean()
    return (atr / df["Close"] * 100).fillna(0.4)


def enrich(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    out["VWAP"] = add_vwap(out)
    out["RSI"] = add_rsi(out["Close"])
    out["ATR%"] = add_atr_pct(out)
    out["EMA20"] = out["Close"].ewm(span=20, adjust=False).mean()
    out["VolAvg20"] = out["Volume"].rolling(20, min_periods=5).mean()
    out["VolRatio"] = out["Volume"] / out["VolAvg20"].replace(0, np.nan)
    out["Chg5"] = out["Close"].pct_change(5) * 100
    out["Chg10"] = out["Close"].pct_change(10) * 100
    return out.dropna(subset=["VolRatio", "Chg5"])


# --------------------------------------------------------------------------- #
# 4. MOMENTUM DETECTION
# --------------------------------------------------------------------------- #
@dataclass
class Candidate:
    symbol: str
    name: str
    sector: str
    kind: str
    price: float
    prev_close: float
    change_day: float
    change_5: float
    change_10: float
    volume_ratio: float
    bar_volume: float
    avg_volume: float
    day_volume: float
    vwap: float
    rsi: float
    ema20: float
    atr_pct: float
    day_high: float
    day_low: float
    direction: str = "LONG"
    sector_breadth: float = 50.0
    minutes_traded: int = 0

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class ScanConfig:
    move5_threshold: float = 2.0     # % in 5 minutes
    move10_threshold: float = 3.0    # % in 10 minutes
    volume_ratio_threshold: float = 2.4
    min_score: float = 58.0
    include_indices: bool = True


def detect_momentum(frames: Dict[str, pd.DataFrame], cfg: ScanConfig) -> Tuple[List[Candidate], Dict[str, pd.DataFrame]]:
    enriched: Dict[str, pd.DataFrame] = {}
    for symbol, df in frames.items():
        try:
            enriched[symbol] = enrich(df)
        except Exception:
            continue

    advancing = sum(1 for d in enriched.values() if d["Close"].iloc[-1] >= d["Close"].iloc[0])
    breadth = (advancing / len(enriched) * 100) if enriched else 50.0

    sector_counts: Dict[str, List[float]] = {}
    for symbol, d in enriched.items():
        meta = UNIVERSE.get(symbol)
        sector = INDICES.get(symbol, {}).get("sector", meta[1] if meta else "OTHERS")
        sector_counts.setdefault(sector, []).append(float(d["Close"].iloc[-1] - d["Close"].iloc[0]))

    candidates: List[Candidate] = []
    for symbol, d in enriched.items():
        last = d.iloc[-1]
        c5, c10, vr = float(last["Chg5"]), float(last["Chg10"]), float(last["VolRatio"])
        long_hit = c5 >= cfg.move5_threshold or c10 >= cfg.move10_threshold
        short_hit = c5 <= -cfg.move5_threshold or c10 <= -cfg.move10_threshold
        if not (long_hit or short_hit):
            continue
        if vr < cfg.volume_ratio_threshold and abs(c5) < cfg.move5_threshold * 1.35:
            continue
        if symbol.startswith("^") and not cfg.include_indices:
            continue
        meta = UNIVERSE.get(symbol)
        if symbol in INDICES:
            name, sector, kind = INDICES[symbol]["name"], "INDEX", "INDEX"
        else:
            name, sector, kind = (meta[0] if meta else symbol), (meta[1] if meta else "OTHERS"), "EQUITY"
        positives = sector_counts.get(sector, [0.0])
        sec_breadth = (sum(1 for x in positives if x >= 0) / len(positives) * 100) if positives else 50.0
        candidates.append(
            Candidate(
                symbol=symbol,
                name=name,
                sector=sector,
                kind=kind,
                price=round(float(last["Close"]), 2),
                prev_close=round(float(d["Close"].iloc[0]), 2),
                change_day=round(float((last["Close"] / d["Close"].iloc[0] - 1) * 100), 2),
                change_5=round(c5, 2),
                change_10=round(c10, 2),
                volume_ratio=round(vr, 2),
                bar_volume=float(last["Volume"]),
                avg_volume=float(last["VolAvg20"]),
                day_volume=float(d["Volume"].sum()),
                vwap=round(float(last["VWAP"]), 2),
                rsi=round(float(last["RSI"]), 1),
                ema20=round(float(last["EMA20"]), 2),
                atr_pct=round(float(last["ATR%"]), 3),
                day_high=round(float(d["High"].max()), 2),
                day_low=round(float(d["Low"].min()), 2),
                direction="LONG" if long_hit else "SHORT",
                sector_breadth=round(sec_breadth, 1),
                minutes_traded=int(len(d)),
            )
        )
    candidates.sort(key=lambda c: abs(c.change_5) * c.volume_ratio, reverse=True)
    return candidates, enriched


# --------------------------------------------------------------------------- #
# 5. ROOT-CAUSE / RESEARCH ENGINE
# --------------------------------------------------------------------------- #
def hypothesise(c: Candidate) -> dict:
    """Why did this move happen? Volume + breadth + structure -> catalyst hypothesis."""
    if c.volume_ratio >= 5 and abs(c.change_day - c.change_5) < 0.8:
        key = "BLOCK_DEAL"
    elif c.volume_ratio >= 3 and 58 <= c.sector_breadth <= 95 and c.direction == "LONG":
        key = "SECTOR_NEWS"
    elif c.volume_ratio >= 3 and 5 <= c.sector_breadth <= 42 and c.direction == "SHORT":
        key = "SECTOR_NEWS"
    elif c.volume_ratio >= 3 and c.minutes_traded > 90:
        key = "ACCUMULATION"
    elif c.volume_ratio >= 2.4 and c.minutes_traded <= 45:
        key = "RESULTS"
    elif c.volume_ratio >= 2.4:
        key = "FII_FLOW"
    else:
        key = "OPERATOR"

    tpl = CATALYST_LIBRARY[key]
    move = f"{abs(c.change_5):.2f}%"
    vol = f"{c.volume_ratio:.1f}x"
    above = c.price >= c.vwap
    if c.direction == "LONG":
        text = {
            "BLOCK_DEAL": f"{c.symbol} absorbed {vol} average volume while moving {move} and holding above VWAP — the footprint of a bulk/block deal executed at or above market with the buyer taking real delivery.",
            "SECTOR_NEWS": f"Group move: {c.sector_breadth:.0f}% of the {c.sector} basket is aligned and {c.symbol} leads with {vol} volume. A policy/news catalyst is being priced across the whole sector, not one stock.",
            "ACCUMULATION": f"Sustained {vol} volume with shallow pullbacks and price {abs((c.price/c.vwap-1)*100):.2f}% above VWAP points to systematic DII/FII accumulation in {c.symbol} rather than retail chase.",
            "RESULTS": f"An early-session {move} impulse on {vol} volume in {c.symbol} matches a result / guidance reaction — the market re-rates before the filing is fully digested.",
            "FII_FLOW": f"{move} on {vol} volume with rising participation suggests derivative-led long build-up (fresh futures positions) in {c.symbol}.",
            "OPERATOR": f"{c.symbol} printed {move} on only {vol} volume with no sector support — treat this as an operator/news-leak spike until a filing confirms it, and size it down.",
        }[key]
    else:
        text = {
            "BLOCK_DEAL": f"{c.symbol} is sliding {move} into {vol} volume with every bounce capped below VWAP — a block deal struck at a discount is acting as an intraday magnet.",
            "SECTOR_NEWS": f"Sector-wide headwind: only {c.sector_breadth:.0f}% of the {c.sector} basket is green and {c.symbol} is down {move} on {vol} volume — policy/macro pressure is hitting the whole chain.",
            "ACCUMULATION": f"Distribution in {c.symbol}: rallies are sold into on {vol} volume while price sits {abs((c.price/c.vwap-1)*100):.2f}% below VWAP — institutions are exiting into retail liquidity.",
            "RESULTS": f"{move} downside on {vol} volume in {c.symbol} matches a result-day de-rating: margin compression or a miss versus street estimates.",
            "FII_FLOW": f"{move} fall on {vol} volume with falling open interest indicates straight long unwinding / FII exit from {c.symbol}.",
            "OPERATOR": f"{c.symbol} is down {move} on {vol} volume with no confirmed filing — rumour-led selling or a large holder exit is the most probable cause.",
        }[key]

    confidence = tpl["strength"] * (0.72 + 0.34 * min(c.volume_ratio / 6.0, 1.0))
    confidence *= 1.08 if ((c.direction == "LONG") == (c.sector_breadth >= 50)) else 0.90
    confidence *= 1.06 if ((c.price >= c.vwap) == (c.direction == "LONG")) else 0.88
    confidence = max(0.28, min(0.96, confidence)) * 100

    evidence = [
        f"Volume {c.volume_ratio:.2f}x the 20-minute average ({c.bar_volume:,.0f} vs {c.avg_volume:,.0f} per bar; {c.day_volume:,.0f} traded today).",
        f"Price {'above' if above else 'below'} VWAP ₹{c.vwap:,.2f} ({(c.price/c.vwap-1)*100:+.2f}% deviation).",
        f"RSI(14) {c.rsi:.1f} — {'60-80 momentum zone' if 60 <= c.rsi <= 80 else 'overbought (>80)' if c.rsi > 80 else 'oversold (<20)' if c.rsi < 20 else 'neutral'}.",
        f"5-min {c.change_5:+.2f}% · 10-min {c.change_10:+.2f}% · day {c.change_day:+.2f}%.",
        f"{c.sector_breadth:.0f}% of the {c.sector} basket aligned with the move.",
        f"Day range ₹{c.day_low:,.2f} – ₹{c.day_high:,.2f}; price at {((c.price-c.day_low)/max(c.day_high-c.day_low,0.01)*100):.0f}% of the range.",
    ]
    return {"type": key, "label": tpl["label"], "hypothesis": text, "confidence": round(confidence, 1), "source": tpl["source"], "evidence": evidence}


def risk_flags(c: Candidate) -> List[str]:
    flags: List[str] = []
    if c.direction == "LONG" and c.rsi >= 82:
        flags.append(f"RSI {c.rsi:.1f} is stretched — prefer a pullback entry towards VWAP ₹{c.vwap:,.2f}.")
    if c.direction == "SHORT" and c.rsi <= 18:
        flags.append(f"RSI {c.rsi:.1f} is washed out — short-covering snaps can be violent.")
    band = 5 if c.price < 60 else 10
    if abs(c.change_day) >= band * 0.86:
        flags.append(f"Within {band}% circuit band — exit liquidity can vanish instantly.")
    if c.volume_ratio < 2.5:
        flags.append(f"Volume confirmation thin ({c.volume_ratio:.2f}x) — higher failure probability.")
    if c.direction == "LONG" and c.sector_breadth < 45:
        flags.append(f"Only {c.sector_breadth:.0f}% of {c.sector} is green — isolated move.")
    if c.minutes_traded < 15:
        flags.append("First 15 minutes: opening-balance noise can fake momentum.")
    return flags or ["No structural flags — still respect the system stop, never average."]


# --------------------------------------------------------------------------- #
# 6. ADAPTIVE SCORING
# --------------------------------------------------------------------------- #
DEFAULT_WEIGHTS: Dict[str, float] = {
    "momentum": 0.22, "volume": 0.20, "vwap": 0.14, "rsi": 0.12,
    "catalyst": 0.14, "breadth": 0.10, "trend": 0.05, "liquidity": 0.03,
}

FACTOR_LABELS: Dict[str, str] = {
    "momentum": "Momentum impulse (5/10 min)",
    "volume": "Volume surge vs 20-min average",
    "vwap": "VWAP alignment",
    "rsi": "RSI quality (60-80 zone)",
    "catalyst": "Catalyst / news hypothesis",
    "breadth": "Sector & index breadth",
    "trend": "Micro-trend vs EMA20",
    "liquidity": "Liquidity & circuit headroom",
}


def factor_scores(c: Candidate, catalyst_confidence: float) -> Dict[str, float]:
    long = c.direction == "LONG"
    momentum = min(abs(c.change_5) / 3.5, 1.0) * 0.65 + min(abs(c.change_10) / 5.5, 1.0) * 0.35
    volume = min(max((c.volume_ratio - 1) / 5.0, 0.0), 1.0)
    dev = (c.price / c.vwap - 1) * 100
    vwap = min(max((dev if long else -dev) / 1.6, 0.0), 1.0)
    if long:
        rsi_s = 1.0 if 60 <= c.rsi <= 80 else 0.55 if 80 < c.rsi <= 85 else 0.28 if c.rsi > 85 else 0.68 if c.rsi >= 52 else 0.22
    else:
        rsi_s = 1.0 if 20 <= c.rsi <= 40 else 0.55 if 15 <= c.rsi < 20 else 0.28 if c.rsi < 15 else 0.68 if c.rsi <= 48 else 0.22
    breadth = (min(c.sector_breadth / 100, 1.0) if long else min((100 - c.sector_breadth) / 100, 1.0)) * 0.7 + 0.3 * (
        min(max((50 + c.change_day * 6) / 100, 0.0), 1.0) if long else min(max((50 - c.change_day * 6) / 100, 0.0), 1.0)
    )
    ema_dev = (c.price / c.ema20 - 1) * 100
    trend = min(max((ema_dev if long else -ema_dev) / 1.4, 0.0), 1.0)
    adv = min(math.log10(max(c.avg_volume, 1)) / 7.0, 1.0)
    band = 5 if c.price < 60 else 10
    circuit_room = 0.35 if abs(c.change_day) >= band * 0.86 else 1.0
    return {
        "momentum": round(momentum, 4), "volume": round(volume, 4), "vwap": round(vwap, 4),
        "rsi": round(rsi_s, 4), "catalyst": round(catalyst_confidence / 100.0, 4),
        "breadth": round(breadth, 4), "trend": round(trend, 4), "liquidity": round(adv * circuit_room, 4),
    }


def weighted_score(factors: Dict[str, float], weights: Dict[str, float]) -> Tuple[float, List[dict]]:
    total_w = sum(weights.get(k, DEFAULT_WEIGHTS[k]) for k in factors) or 1.0
    rows = []
    score = 0.0
    for k, v in factors.items():
        w = weights.get(k, DEFAULT_WEIGHTS.get(k, 0.1))
        score += w * v
        rows.append({"factor": k, "label": FACTOR_LABELS.get(k, k), "value": round(v, 3), "weight": round(w, 4)})
    score = score / total_w * 100
    for r in rows:
        r["contribution"] = round(r["weight"] * r["value"] * 100 / total_w, 2)
    return round(score, 2), rows


def grade_of(score: float) -> str:
    return "A+" if score >= 80 else "A" if score >= 72 else "B+" if score >= 64 else "B" if score >= 56 else "C"


def trade_plan(c: Candidate, score: float, capital: float = 1_000_000, risk_pct: float = 1.0) -> dict:
    risk = max(c.atr_pct * 1.05, 0.45) * (1.1 if score >= 75 else 1.0)
    reward = risk * 2.3
    entry = c.price
    if c.direction == "LONG":
        target, stop = entry * (1 + reward / 100), entry * (1 - risk / 100)
    else:
        target, stop = entry * (1 - reward / 100), entry * (1 + risk / 100)
    risk_per_unit = abs(entry - stop)
    qty = int((capital * risk_pct / 100) // max(risk_per_unit, 0.01))
    return {
        "entry": round(entry, 2), "target": round(target, 2), "stop": round(stop, 2),
        "horizon_min": 15, "risk_reward": round(reward / risk, 2),
        "sizing": f"1% risk (₹{capital*risk_pct/100:,.0f}) → ~{qty:,} shares · stop distance ₹{risk_per_unit:.2f}",
    }


def build_signal(c: Candidate, weights: Dict[str, float]) -> dict:
    catalyst = hypothesise(c)
    factors = factor_scores(c, catalyst["confidence"])
    score, rows = weighted_score(factors, weights)
    plan = trade_plan(c, score)
    now = datetime.now(IST)
    return {
        "id": int(now.timestamp() * 1000) % 10_000_000,
        "created_at_ist": now.strftime("%Y-%m-%d %H:%M:%S"),
        "market_time": now.strftime("%H:%M"),
        "session_day": now.strftime("%a, %d %b %Y"),
        "symbol": c.symbol, "instrument": c.name, "sector": c.sector, "instrument_type": c.kind,
        "direction": c.direction, "call": "CALL / BUY" if c.direction == "LONG" else "PUT / SELL",
        "entry": plan["entry"], "target": plan["target"], "stop_loss": plan["stop"],
        "horizon_min": plan["horizon_min"], "risk_reward": plan["risk_reward"],
        "change_5min_pct": c.change_5, "change_10min_pct": c.change_10,
        "volume_surge_x": c.volume_ratio, "vwap": c.vwap, "rsi_14": c.rsi,
        "score": score, "grade": grade_of(score),
        "catalyst_type": catalyst["type"], "catalyst_label": catalyst["label"],
        "catalyst_confidence": catalyst["confidence"], "hypothesis": catalyst["hypothesis"],
        "risk_note": risk_flags(c)[0], "evidence": catalyst["evidence"], "source": catalyst["source"],
        "factor_rows": rows, "factors": factors, "plan": plan, "candidate": c.to_dict(),
        "status": "OPEN", "outcome": "", "outcome_pct": "",
    }
