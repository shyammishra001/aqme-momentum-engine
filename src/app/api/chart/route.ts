import { NextResponse } from "next/server";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { bars, news, signals } from "@/db/schema";
import { ensureSeeded } from "@/lib/seed";
import { UNIVERSE } from "@/lib/market";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  await ensureSeeded();
  const url = new URL(req.url);
  const symbol = (url.searchParams.get("symbol") || "RELIANCE").toUpperCase();
  const meta = UNIVERSE.find((m) => m.symbol === symbol) ?? UNIVERSE[3];

  const series = await db
    .select()
    .from(bars)
    .where(eq(bars.symbol, meta.symbol))
    .orderBy(asc(bars.ts))
    .limit(260);

  const parent = meta.kind === "INDEX" ? "NIFTY 50" : meta.parent;
  const idxSeries = await db
    .select()
    .from(bars)
    .where(eq(bars.symbol, parent))
    .orderBy(asc(bars.ts))
    .limit(260);

  const feed = await db
    .select()
    .from(news)
    .where(eq(news.symbol, meta.symbol))
    .orderBy(desc(news.publishedAt))
    .limit(8);

  const indexFeed = await db
    .select()
    .from(news)
    .orderBy(desc(news.publishedAt))
    .limit(6);

  const related = await db
    .select()
    .from(signals)
    .where(eq(signals.symbol, meta.symbol))
    .orderBy(desc(signals.createdAt))
    .limit(6);

  const last = series[series.length - 1];
  const dayOpen = series.find((b) => b.ts >= (last?.ts ?? 0) - 6 * 60) ?? series[0];

  return NextResponse.json({
    meta,
    parent,
    bars: series,
    indexBars: idxSeries,
    feed,
    indexFeed,
    related,
    stats: last
      ? {
          ltp: last.close,
          dayChg: Math.round((last.close - dayOpen.open) * 100) / 100,
          dayChgPct: Math.round(((last.close - dayOpen.open) / dayOpen.open) * 10000) / 100,
          vwap: last.vwap,
          rvol: last.rvol,
          rsi: last.rsi,
          adx: last.adx,
          atr: last.atr,
          ema9: last.ema9,
          ema21: last.ema21,
          ema50: last.ema50,
          orHigh: last.orHigh,
          orLow: last.orLow,
        }
      : null,
  });
}
