// Shared domain types for the Autonomous Quant & Telegram Momentum Engine (AQME).

export type InstrumentType = "INDEX" | "EQUITY";
export type Direction = "LONG" | "SHORT";
export type SignalStatus = "OPEN" | "RESOLVED" | "EXPIRED";
export type Outcome = "WIN" | "LOSS" | "SCRATCH";

export interface FactorRow {
  key: string;
  label: string;
  value: number; // normalised 0..1
  raw: string; // human readable raw reading
  weight: number;
  contribution: number;
}

export interface ResearchBreakdown {
  headline: string;
  summary: string;
  generatedAt: string;
  volumeSurge: {
    ratio: number;
    barVolume: number;
    avgVolume: number;
    verdict: string;
  };
  vwap: {
    value: number;
    position: "ABOVE" | "BELOW";
    deviationPct: number;
    verdict: string;
  };
  rsi: {
    value: number;
    zone: "OVERSOLD" | "NEUTRAL" | "MOMENTUM" | "OVERBOUGHT";
    verdict: string;
  };
  catalyst: {
    type: string;
    label: string;
    hypothesis: string;
    confidence: number;
    evidence: string[];
    source: string;
  };
  risks: string[];
  plan: {
    entry: number;
    target: number;
    stop: number;
    horizonMin: number;
    riskReward: number;
    sizing: string;
  };
  factorTable: FactorRow[];
}

export interface SignalRecord {
  id: number;
  createdAt: string;
  marketTime: string;
  sessionDay: string;
  symbol: string;
  instrument: string;
  sector: string;
  type: InstrumentType;
  direction: Direction;
  call: string;
  entry: number;
  target: number;
  stopLoss: number;
  horizonMin: number;
  change5: number;
  change10: number;
  volumeRatio: number;
  vwap: number;
  rsi: number;
  score: number;
  grade: string;
  factors: Record<string, number>;
  research: ResearchBreakdown;
  spark: number[];
  status: SignalStatus;
  outcome: Outcome | null;
  outcomePct: number | null;
  resolvedAt: string | null;
  telegramSent: boolean;
  telegramSentAt: string | null;
  telegramError: string | null;
  githubSynced: boolean;
  githubCommit: string | null;
}

export interface Quote {
  symbol: string;
  name: string;
  sector: string;
  type: InstrumentType;
  price: number;
  changePct: number;
  change5: number;
  change10: number;
  volumeRatio: number;
  vwap: number;
  rsi: number;
  dayRangePct: number;
  spark: number[];
  state: "QUIET" | "BUILDING" | "BREAKOUT" | "BREAKDOWN";
}

export interface CycleEvent {
  id: number;
  at: string;
  marketTime: string;
  scanned: number;
  momentumHits: number;
  signalsCreated: number;
  breadth: number;
  note: string;
}

export interface ScanSnapshot {
  marketTime: string;
  sessionDay: string;
  cycle: number;
  universeSize: number;
  breadth: number;
  advancing: number;
  declining: number;
  vix: number;
  indices: Quote[];
  movers: Quote[];
  radar: Quote[];
  newSignalIds: number[];
  cycles: CycleEvent[];
  actions: string[];
}

export interface WeightRow {
  factor: string;
  label: string;
  weight: number;
  samples: number;
  wins: number;
  edge: number;
}

export interface LearningRun {
  id: number;
  ranAt: string;
  evaluated: number;
  winRate: number;
  avgScore: number;
  bestFactor: string;
  worstFactor: string;
  weights: Record<string, number>;
  note: string;
}

export interface Stats {
  totalSignals: number;
  resolved: number;
  wins: number;
  losses: number;
  scratches: number;
  winRate: number;
  avgScore: number;
  telegramSent: number;
  githubSynced: number;
  topSymbols: { symbol: string; count: number }[];
  sectorMix: { sector: string; count: number }[];
  scoreBuckets: { bucket: string; total: number; wins: number }[];
}

export type SettingsMap = Record<string, string>;
