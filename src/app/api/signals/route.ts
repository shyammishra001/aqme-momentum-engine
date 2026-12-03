import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { signals } from "@/db/schema";
import { ensureSeeded } from "@/lib/seed";
import { runScan } from "@/lib/engine";

export const dynamic = "force-dynamic";

async function payload() {
  const open = await db
    .select()
    .from(signals)
    .where(eq(signals.status, "OPEN"))
    .orderBy(desc(signals.createdAt));
  const closed = await db
    .select()
    .from(signals)
    .orderBy(desc(signals.createdAt))
    .limit(40);
  const wins = closed.filter((s) => s.status === "WIN").length;
  const losses = closed.filter((s) => s.status === "LOSS").length;
  const settled = wins + losses;
  return {
    open,
    recent: closed.slice(0, 24),
    stats: {
      open: open.length,
      wins,
      losses,
      winRate: settled ? Math.round((wins / settled) * 1000) / 10 : 0,
      avgConfidence: open.length
        ? Math.round((open.reduce((s, x) => s + x.confidence, 0) / open.length) * 10) / 10
        : 0,
    },
  };
}

export async function GET() {
  await ensureSeeded();
  return NextResponse.json(await payload());
}

export async function POST() {
  await ensureSeeded();
  const scan = await runScan();
  return NextResponse.json({ scan, ...(await payload()) });
}
