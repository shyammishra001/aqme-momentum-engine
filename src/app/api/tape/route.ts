import { NextResponse } from "next/server";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { bars, symbols } from "@/db/schema";
import { ensureSeeded } from "@/lib/seed";
import { UNIVERSE } from "@/lib/market";

export const dynamic = "force-dynamic";

export type MarketPhase = "PRE-OPEN" | "LIVE" | "CLOSED" | "HOLIDAY";

export function marketPhase(d = new Date()): MarketPhase {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const mins = Number(get("hour")) * 60 + Number(get("minute"));
  const wd = get("weekday");
  if (wd === "Sat" || wd === "Sun") return "HOLIDAY";
  if (mins < 9 * 60 + 15) return "PRE-OPEN";
  if (mins <= 15 * 60 + 30) return "LIVE";
  return "CLOSED";
}

export async function GET() {
  await ensureSeeded();
  const syms = UNIVERSE.map((m) => m.symbol);
  const rows = await db
    .select()
    .from(bars)
    .where(inArray(bars.symbol, syms))
    .orderBy(asc(bars.symbol), desc(bars.ts));

  const lastTwo = new Map<string, Array<{ close: number; open: number; rvol: number; ts: number }>>();
  for (const b of rows) {
    const arr = lastTwo.get(b.symbol);
    if (!arr) lastTwo.set(b.symbol, [{ close: b.close, open: b.open, rvol: b.rvol, ts: b.ts }]);
    else if (arr.length < 2) arr.push({ close: b.close, open: b.open, rvol: b.rvol, ts: b.ts });
  }

  const quotes = [] as Array<{
    symbol: string;
    name: string;
    kind: string;
    sector: string;
    ltp: number;
    prev: number;
    chg: number;
    chgPct: number;
    rvol: number;
    ts: number;
  }>;

  for (const [sym, pair] of lastTwo) {
    const [last, prevBar] = pair;
    const meta = UNIVERSE.find((m) => m.symbol === sym)!;
    const prevClose = prevBar ? prevBar.close : last.open;
    quotes.push({
      symbol: sym,
      name: meta.name,
      kind: meta.kind,
      sector: meta.sector,
      ltp: last.close,
      prev: prevClose,
      chg: Math.round((last.close - prevClose) * 100) / 100,
      chgPct: Math.round(((last.close - prevClose) / prevClose) * 10000) / 100,
      rvol: last.rvol,
      ts: last.ts,
    });
  }

  const metaRows = await db.select().from(symbols);
  return NextResponse.json({
    phase: marketPhase(),
    ist: new Date().toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour12: false }),
    quotes,
    universe: metaRows.length,
  });
}
