import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/** Instrument universe: NSE cash stocks + NSE indices. */
export const symbols = pgTable("symbols", {
  symbol: text("symbol").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(), // "STOCK" | "INDEX"
  parent: text("parent").notNull(), // parent index used for alignment check
  sector: text("sector").notNull(),
  base: doublePrecision("base").notNull(),
  lot: integer("lot").notNull().default(1),
});

/**
 * 10-minute intraday bars with pre-computed indicator columns.
 * Indicators are computed once at seed time so the live scanner can read
 * them straight off Postgres without recomputation.
 */
export const bars = pgTable(
  "bars",
  {
    id: serial("id").primaryKey(),
    symbol: text("symbol").notNull(),
    ts: integer("ts").notNull(), // epoch minutes (IST session aligned)
    open: doublePrecision("open").notNull(),
    high: doublePrecision("high").notNull(),
    low: doublePrecision("low").notNull(),
    close: doublePrecision("close").notNull(),
    volume: doublePrecision("volume").notNull(),
    vwap: doublePrecision("vwap").notNull(),
    ema9: doublePrecision("ema9").notNull(),
    ema21: doublePrecision("ema21").notNull(),
    ema50: doublePrecision("ema50").notNull(),
    rsi: doublePrecision("rsi").notNull(),
    adx: doublePrecision("adx").notNull(),
    atr: doublePrecision("atr").notNull(),
    rvol: doublePrecision("rvol").notNull(),
    orHigh: doublePrecision("or_high").notNull(),
    orLow: doublePrecision("or_low").notNull(),
  },
  (t) => ({ barsSymbolTs: index("bars_symbol_ts").on(t.symbol, t.ts) }),
);

/** A generated signal — also the row source for signals_log.csv. */
export const signals = pgTable("signals", {
  id: serial("id").primaryKey(),
  symbol: text("symbol").notNull(),
  name: text("name").notNull(),
  direction: text("direction").notNull(), // BULLISH | BEARISH
  instrument: text("instrument").notNull(), // CE / PE / EQ
  entry: doublePrecision("entry").notNull(),
  stopLoss: doublePrecision("stop_loss").notNull(),
  target1: doublePrecision("target1").notNull(),
  target2: doublePrecision("target2").notNull(),
  confidence: integer("confidence").notNull(),
  formula: text("formula").notNull(), // e.g. "R1+R2+R3+R4"
  status: text("status").notNull().default("OPEN"), // OPEN | WIN | LOSS
  reason: text("reason").notNull(),
  confirmations: jsonb("confirmations").$type<Record<string, boolean>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp("closed_at", { withTimezone: true }),
});

/** 5-year backtest output per rule. Only winRate > 0.65 is enabled live. */
export const rules = pgTable("rules", {
  key: text("key").primaryKey(),
  num: integer("num").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  winRate: doublePrecision("win_rate").notNull(),
  avgRR: doublePrecision("avg_rr").notNull(),
  maxDD: doublePrecision("max_dd").notNull(),
  profitFactor: doublePrecision("profit_factor").notNull(),
  trades: integer("trades").notNull(),
  exposure: text("exposure").notNull(),
  weight: doublePrecision("weight").notNull().default(1),
  enabled: boolean("enabled").notNull().default(false),
});

/** Normalised equity curve per rule (indexed to 100 at day 0). */
export const equity = pgTable("equity", {
  ruleKey: text("rule_key").notNull(),
  day: integer("day").notNull(),
  value: doublePrecision("value").notNull(),
});

/** News / NSE announcement feed attached to symbols. */
export const news = pgTable("news", {
  id: serial("id").primaryKey(),
  symbol: text("symbol").notNull(),
  headline: text("headline").notNull(),
  source: text("source").notNull(),
  tag: text("tag").notNull(), // BULK DEAL | ANNOUNCEMENT | SECTOR | RESULTS
  url: text("url").notNull(),
  sentiment: text("sentiment").notNull(), // POSITIVE | NEGATIVE | NEUTRAL
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
});

export type SymbolRow = typeof symbols.$inferSelect;
export type BarRow = typeof bars.$inferSelect;
export type SignalRow = typeof signals.$inferSelect;
export type RuleRow = typeof rules.$inferSelect;
export type NewsRow = typeof news.$inferSelect;
