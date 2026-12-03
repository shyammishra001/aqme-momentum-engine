import type { Candidate } from "@/lib/simulator";
import type { Direction, ResearchBreakdown } from "@/lib/types";
import { clamp, compactVolume, round } from "@/lib/indicators";

interface CatalystTemplate {
  label: string;
  long: string;
  short: string;
  source: string;
  strength: number;
}

export const CATALYST_LIBRARY: Record<string, CatalystTemplate> = {
  RESULTS_BEAT: {
    label: "Quarterly earnings reaction",
    long:
      "{sym} ripped {move} in the last {win} minutes on {vol}x average volume — the signature of a post-result re-rating: revenue/EBITDA above street estimates with an upward margin commentary.",
    short:
      "{sym} cracked {move} in {win} minutes on {vol}x average volume — classic result-day de-rating: margin compression / misses versus estimates and a cautious guidance tone.",
    source: "Exchange filing · Regulation 30/33 result intimation",
    strength: 0.86,
  },
  ORDER_WIN: {
    label: "Large order / contract win",
    long:
      "A directional impulse of {move} with {vol}x volume in {sym} typically reflects an order-book event (L1 selection, EPC or export contract). The market is discounting the order-to-annual-revenue ratio before the filing is digested.",
    short:
      "{sym} order-book stress: {move} downside on {vol}x volume points to contract cancellation, execution slippage or a deferred capex cycle being priced in.",
    source: "Exchange filing · Regulation 30 (order book) / company press release",
    strength: 0.82,
  },
  BLOCK_DEAL_BUY: {
    label: "Bulk / block deal — buyer side",
    long:
      "{vol}x delivery-heavy volume with price holding above VWAP in {sym} indicates a block/bulk deal struck at or above market, with the buyer taking real delivery — not a scalping spike.",
    short:
      "Block/bulk deal at a discount: {sym} is absorbing {vol}x volume while sliding {move}; the deal price is acting as an intraday magnet and capping every bounce below VWAP.",
    source: "NSE/BSE bulk & block deal window data (T+0 / post-close confirmation)",
    strength: 0.78,
  },
  INSTITUTIONAL_ACCUMULATION: {
    label: "Institutional accumulation",
    long:
      "Sustained {vol}x volume with shallow pullbacks and price glued {vwapdev} above VWAP in {sym} points to systematic DII/FII accumulation rather than retail chase.",
    short:
      "Distribution pattern in {sym}: every rally is sold into on {vol}x volume and price is {vwapdev} below VWAP — institutions are offloading into retail liquidity.",
    source: "Delivery % + intraday tick footprint (institutional footprint proxy)",
    strength: 0.8,
  },
  BROKER_UPGRADE: {
    label: "Broker upgrade / target revision",
    long:
      "{sym} is up {move} on {vol}x volume with no sector support — the pattern of a sell-side upgrade or a sharp target-price revision circulating in institutional desks.",
    short:
      "Downgrade / target cut in {sym}: {move} fall on {vol}x volume, valuation reset triggered by a broker note or a downgrade chain.",
    source: "Broker research note circulation (unconfirmed publicly)",
    strength: 0.68,
  },
  GUIDANCE_RAISE: {
    label: "Management guidance raise",
    long:
      "Investor-call / management commentary driven move: {sym} {move} on {vol}x volume as FY guidance (revenue growth, margins, capex) is revised upward.",
    short:
      "Guidance cut / capex deferral in {sym}: {move} on {vol}x volume after management lowered the FY outlook on the investor call.",
    source: "Investor presentation / earnings call transcript",
    strength: 0.74,
  },
  SECTOR_POLICY_TAILWIND: {
    label: "Sector-wide policy tailwind",
    long:
      "This is a group move, not a single-stock event: {breadth}% of the {sector} basket is green and {sym} is leading with {vol}x volume. Policy/PLI/tariff/duty news is being priced across the sector.",
    short:
      "Sector-wide policy headwind: {breadth}% of the {sector} basket is red and {sym} is the worst performer on {vol}x volume — duty hike, price control or regulatory tightening is hitting the whole chain.",
    source: "Ministry / regulator notification, sector news wire",
    strength: 0.84,
  },
  SECTOR_POLICY_HEADWIND: {
    label: "Sector-wide policy headwind",
    long:
      "Counter-trend strength inside a weak {sector} basket ({breadth}% green) — {sym} is absorbing sector selling on {vol}x volume, a relative-strength signal.",
    short:
      "{sector} basket under pressure ({breadth}% green) with {sym} down {move} on {vol}x volume — sector level policy/macro headwind is the dominant driver.",
    source: "Ministry / regulator notification, sector news wire",
    strength: 0.8,
  },
  FII_ACCUMULATION: {
    label: "FII / DII flow burst",
    long:
      "Index-futures led buying: {sym} {move} on {vol}x volume while NIFTY breadth supports the move — fresh long build-up in the derivative segment.",
    short:
      "Long unwinding / fresh short build-up in {sym}: {move} on {vol}x volume with futures OI rising — FII flows are driving the leg down.",
    source: "NSE derivative OI + provisional FII/DII flow data",
    strength: 0.72,
  },
  FII_EXIT: {
    label: "FII exit / long unwinding",
    long:
      "Short-covering bounce in {sym} after heavy unwinding: {move} up on {vol}x volume with futures OI falling — this is covering, not fresh demand.",
    short:
      "{sym} is seeing straight FII exit: {move} down on {vol}x volume with falling OI confirming long unwinding rather than fresh shorts.",
    source: "NSE derivative OI + provisional FII/DII flow data",
    strength: 0.76,
  },
  CAPACITY_EXPANSION: {
    label: "Capex / capacity expansion",
    long:
      "Capex-cycle repricing: {sym} {move} on {vol}x volume following an expansion, debottlenecking or new-plant commissioning update.",
    short:
      "Capex worry: {sym} {move} lower on {vol}x volume as the street questions ROI and balance-sheet stretch from the announced expansion.",
    source: "Exchange filing · Regulation 30 (capex) / board meeting outcome",
    strength: 0.7,
  },
  INDEX_INCLUSION: {
    label: "Index inclusion / rebalance flow",
    long:
      "Passive-flow driven: {sym} {move} on {vol}x volume with a broad, low-volatility grind — index inclusion/rebalancing forces mechanically buying the float.",
    short:
      "Index deletion / rebalance selling: {sym} {move} down on {vol}x volume as passive funds mechanically reduce the position.",
    source: "Index provider notification (NIFTY / MSCI rebalance)",
    strength: 0.66,
  },
  REGULATORY_ACTION: {
    label: "Regulatory / statutory action",
    long:
      "Regulatory relief: {sym} {move} up on {vol}x volume after a favourable order, licence renewal or closure of an investigation.",
    short:
      "Regulatory shock: {sym} {move} down on {vol}x volume — show-cause notice, penalty, licence cancellation or an SEBI/tax department action is being discounted.",
    source: "Regulator order / exchange filing · Regulation 30",
    strength: 0.88,
  },
  PLEDGE_INVOCATION: {
    label: "Promoter pledge / OFS overhang",
    long:
      "Pledge reduction / OFS absorption: {sym} {move} up on {vol}x volume as the overhang clears and the offer is subscribed above the floor price.",
    short:
      "Promoter stake sale / pledge invocation overhang: {sym} {move} down on {vol}x volume — supply pressure from an OFS or pledge call is capping the stock.",
    source: "Exchange filing · Regulation 31 (pledge) / OFS announcement",
    strength: 0.8,
  },
  PROMOTER_SELLING: {
    label: "Promoter stake sale",
    long:
      "Stake-sale absorption: {sym} holds up {move} on {vol}x volume — the block is getting absorbed by institutions, a bullish change of hands.",
    short:
      "Promoter/anchor selling: {sym} {move} down on {vol}x volume, the classic footprint of a large holder exiting below market.",
    source: "Exchange filing · Regulation 29 (insider trading) / bulk deal data",
    strength: 0.79,
  },
  PROVISION_WRITEOFF: {
    label: "Provision / write-off shock",
    long:
      "Provision reversal surprise: {sym} {move} up on {vol}x volume as asset quality / provisions came in better than feared.",
    short:
      "Asset-quality shock: {sym} {move} down on {vol}x volume on higher NPA provisions, NCLT exposure or a write-off disclosure.",
    source: "Exchange filing · financial results footnote",
    strength: 0.83,
  },
  RESULTS_MISS: {
    label: "Quarterly earnings disappointment",
    long:
      "Counter-trend absorption in {sym}: the stock is holding {move} higher on {vol}x volume even though the sector is mixed — the result was feared worse than it printed.",
    short:
      "{sym} is down {move} in {win} minutes on {vol}x volume — the classic result-day de-rating: revenue or margins below street estimates, weak guidance, or a one-off charge the market had not modelled.",
    source: "Exchange filing · Regulation 30/33 result intimation",
    strength: 0.87,
  },
  GUIDANCE_CUT: {
    label: "Guidance cut / capex deferral",
    long:
      "Relief rally in {sym}: {move} up on {vol}x volume after the feared guidance cut came in less severe than the street expected.",
    short:
      "Guidance reset in {sym}: {move} down on {vol}x volume as management trimmed the FY outlook (growth, margins or capex) on the investor call.",
    source: "Investor presentation / earnings call transcript",
    strength: 0.76,
  },
  BLOCK_DEAL_SELL: {
    label: "Bulk / block deal — seller side",
    long:
      "Block absorbed: {sym} is holding {move} higher on {vol}x volume — the discount block changed hands into institutional demand, a bullish transfer of ownership.",
    short:
      "{vol}x volume with {sym} sliding {move} and every bounce capped below VWAP — a block/bulk deal struck at a discount is acting as an intraday magnet and suppressing the tape.",
    source: "NSE/BSE bulk & block deal window data (T+0 / post-close confirmation)",
    strength: 0.81,
  },
  BROKER_DOWNGRADE: {
    label: "Broker downgrade / target cut",
    long:
      "Contrarian strength in {sym} ({move} on {vol}x volume) despite a negative note circulating — the downgrade is being bought, which is a bullish change of hands.",
    short:
      "Valuation reset in {sym}: {move} down on {vol}x volume with no sector support — the footprint of a sell-side downgrade or a sharp target-price cut hitting institutional desks.",
    source: "Broker research note circulation (unconfirmed publicly)",
    strength: 0.7,
  },
  UNCLASSIFIED: {
    label: "Unclassified momentum burst",
    long:
      "{sym} shows a {move} impulse on {vol}x volume without a confirmed public catalyst. Treat this as an operator/news-leak driven spike until a filing surfaces — size it down.",
    short:
      "{sym} is down {move} on {vol}x volume with no confirmed filing. Possibilities: rumour-led selling, a large holder exit or an unannounced negative disclosure.",
    source: "No public filing detected — hypothesis only",
    strength: 0.44,
  },
};

function fill(
  template: string,
  ctx: { sym: string; move: string; vol: string; win: string; vwapdev: string; breadth: string; sector: string },
): string {
  return template
    .replaceAll("{sym}", ctx.sym)
    .replaceAll("{move}", ctx.move)
    .replaceAll("{vol}", ctx.vol)
    .replaceAll("{win}", ctx.win)
    .replaceAll("{vwapdev}", ctx.vwapdev)
    .replaceAll("{breadth}", ctx.breadth)
    .replaceAll("{sector}", ctx.sector);
}

export interface CatalystResult {
  type: string;
  label: string;
  hypothesis: string;
  confidence: number;
  source: string;
  evidence: string[];
}

/** When the event tape has no cluster, infer the most probable cause from the footprint itself. */
function inferCatalyst(c: Candidate, direction: Direction): string {
  const q = c.quote;
  const wide = direction === "LONG" ? c.sectorBreadth >= 60 : c.sectorBreadth <= 40;
  if (Math.abs(q.change5) >= 3 && q.volumeRatio >= 4) return direction === "LONG" ? "BLOCK_DEAL_BUY" : "BLOCK_DEAL_SELL";
  if (wide) return direction === "LONG" ? "SECTOR_POLICY_TAILWIND" : "SECTOR_POLICY_HEADWIND";
  if (q.volumeRatio >= 3.4 && c.minutesTraded > 60)
    return direction === "LONG" ? "INSTITUTIONAL_ACCUMULATION" : "FII_EXIT";
  if (q.volumeRatio >= 2.4 && c.minutesTraded <= 45) return direction === "LONG" ? "RESULTS_BEAT" : "RESULTS_MISS";
  if (Math.abs(c.gapPct) >= 1.2) return direction === "LONG" ? "BROKER_UPGRADE" : "BROKER_DOWNGRADE";
  if (q.volumeRatio >= 2.4) return direction === "LONG" ? "FII_ACCUMULATION" : "PROMOTER_SELLING";
  return "UNCLASSIFIED";
}

export function hypothesiseCatalyst(c: Candidate, direction: Direction): CatalystResult {
  const q = c.quote;
  const type = c.event?.catalyst ?? inferCatalyst(c, direction);
  const tpl = CATALYST_LIBRARY[type] ?? CATALYST_LIBRARY.UNCLASSIFIED;
  const move = `${Math.abs(q.change5).toFixed(2)}%`;
  const vol = q.volumeRatio.toFixed(1);
  const dev = ((q.price / q.vwap - 1) * 100).toFixed(2);
  const ctx = {
    sym: q.symbol,
    move,
    vol,
    win: "5-10",
    vwapdev: `${Math.abs(Number(dev))}%`,
    breadth: c.sectorBreadth.toFixed(0),
    sector: q.sector,
  };
  const hypothesis = fill(direction === "LONG" ? tpl.long : tpl.short, ctx);

  // confidence: template prior + volume confirmation + breadth alignment + structure
  let conf = tpl.strength;
  conf *= 0.72 + 0.34 * clamp(q.volumeRatio / 6, 0, 1);
  const breadthAligned = direction === "LONG" ? c.sectorBreadth >= 55 : c.sectorBreadth <= 45;
  conf *= breadthAligned ? 1.08 : 0.9;
  const vwapAligned = direction === "LONG" ? q.price > q.vwap : q.price < q.vwap;
  conf *= vwapAligned ? 1.06 : 0.88;
  if (c.event && c.event.minutesAgo <= 3) conf *= 1.05;
  if (c.event === null) conf *= 0.9;
  conf = clamp(conf, 0.28, 0.96);

  const evidence: string[] = [
    `Volume ${q.volumeRatio.toFixed(2)}x the 20-minute average — ${compactVolume(c.barVolume)} in the last 1-min bar vs ${compactVolume(
      c.avgBarVolume,
    )} average (${compactVolume(c.dayVolume)} traded so far today)`,
    `Price ${vwapAligned ? "trading above" : "trading below"} VWAP ₹${q.vwap.toFixed(2)} (${dev}% deviation)`,
    `RSI(14, 1-min) at ${q.rsi.toFixed(1)} — ${rsiZoneLabel(q.rsi, direction)}`,
    `5-min move ${q.change5 >= 0 ? "+" : ""}${q.change5.toFixed(2)}% · 10-min move ${q.change10 >= 0 ? "+" : ""}${q.change10.toFixed(2)}% · day ${q.changePct >= 0 ? "+" : ""}${q.changePct.toFixed(2)}%`,
    `${c.sectorBreadth.toFixed(0)}% of the ${q.sector} basket aligned with the move`,
    c.event
      ? `Event tape flagged ${c.event.catalyst.replace(/_/g, " ").toLowerCase()} ${c.event.minutesAgo} minute(s) ago${
          c.event.sectorWide ? " (sector-wide cluster)" : " (single-stock)"
        }`
      : "No event-tape cluster flagged — hypothesis derived purely from price/volume footprint",
    `Day-range position ${q.dayRangePct.toFixed(0)}% (0 = low, 100 = high) — ${
      q.dayRangePct > 70 ? "closing strength near the high" : q.dayRangePct < 30 ? "trading near the low" : "mid-range consolidation"
    }`,
  ];

  return {
    type,
    label: tpl.label,
    hypothesis,
    confidence: round(conf * 100, 1),
    source: tpl.source,
    evidence,
  };
}

export function rsiZoneLabel(value: number, direction: Direction): string {
  if (direction === "LONG") {
    if (value >= 85) return "extremely overbought, chase risk high";
    if (value >= 80) return "overbought but momentum intact";
    if (value >= 60) return "inside the 60-80 institutional momentum zone";
    if (value >= 50) return "neutral, momentum not yet confirmed";
    return "below 50 — counter-trend bounce, not a momentum leg";
  }
  if (value <= 15) return "extremely oversold, short-covering risk";
  if (value <= 20) return "oversold but downside momentum intact";
  if (value <= 40) return "inside the 20-40 bearish momentum zone";
  if (value <= 50) return "neutral, downside momentum not yet confirmed";
  return "above 50 — pullback inside an uptrend, not a breakdown";
}

export function rsiZone(value: number): ResearchBreakdown["rsi"]["zone"] {
  if (value >= 80) return "OVERBOUGHT";
  if (value >= 60) return "MOMENTUM";
  if (value >= 40) return "NEUTRAL";
  return "OVERSOLD";
}

export function buildRisks(c: Candidate, direction: Direction, planRR: number): string[] {
  const q = c.quote;
  const risks: string[] = [];
  if (direction === "LONG" && q.rsi >= 82)
    risks.push(`RSI ${q.rsi.toFixed(1)} is stretched — enter on a pullback towards VWAP ₹${q.vwap.toFixed(2)} instead of market-buying the spike.`);
  if (direction === "SHORT" && q.rsi <= 18)
    risks.push(`RSI ${q.rsi.toFixed(1)} is washed out — short-covering snaps can be violent, keep the stop tight.`);
  if (c.nearCircuit)
    risks.push("Price is within striking distance of the circuit limit — exit liquidity can vanish instantly.");
  if (q.volumeRatio < 2.5)
    risks.push(`Volume confirmation is thin (${q.volumeRatio.toFixed(2)}x) — probability of a failed breakout is higher.`);
  if (direction === "LONG" && c.sectorBreadth < 45)
    risks.push(`Only ${c.sectorBreadth.toFixed(0)}% of the ${q.sector} basket is green — this is an isolated move, not a sector trend.`);
  if (direction === "SHORT" && c.sectorBreadth > 55)
    risks.push(`${c.sectorBreadth.toFixed(0)}% of the ${q.sector} basket is green — you are shorting against sector flow.`);
  if (c.minutesTraded < 15)
    risks.push("First 15 minutes of the session: opening-balance noise can fake out momentum signals.");
  if (Math.abs(c.gapPct) > 2)
    risks.push(`Stock gapped ${c.gapPct.toFixed(2)}% at open — gap-fill risk before the trend resumes.`);
  if (q.type === "INDEX")
    risks.push("Index signal — trade via futures/options; spot price has no circuit filter but options premium decay applies.");
  if (planRR < 1.8) risks.push(`Risk-reward of ${planRR.toFixed(2)} is below the 1.8 minimum — reduce position size.`);
  if (risks.length === 0) risks.push("No structural risk flags raised — still respect the system stop, no averaging.");
  return risks;
}
