import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { equity, rules } from "@/db/schema";
import { ensureSeeded } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function GET() {
  await ensureSeeded();
  const ruleRows = await db.select().from(rules).orderBy(rules.num);
  const eqRows = await db.select().from(equity).orderBy(asc(equity.day));

  const curves = new Map<string, Array<{ day: number; value: number }>>();
  for (const r of eqRows) {
    const arr = curves.get(r.ruleKey) ?? [];
    arr.push({ day: r.day, value: r.value });
    curves.set(r.ruleKey, arr);
  }

  const enabled = ruleRows.filter((r) => r.enabled);
  const avgWin = ruleRows.reduce((s, r) => s + r.winRate, 0) / ruleRows.length;
  const best = [...ruleRows].sort((a, b) => b.winRate - a.winRate)[0];
  const worst = [...ruleRows].sort((a, b) => a.winRate - b.winRate)[0];
  const totalTrades = ruleRows.reduce((s, r) => s + r.trades, 0);
  const weightedWins = ruleRows.reduce((s, r) => s + r.trades * r.winRate, 0);

  return NextResponse.json({
    rules: ruleRows,
    curves: Object.fromEntries(curves),
    threshold: 0.65,
    summary: {
      years: 5,
      window: "Feb 2021 → Feb 2026",
      instruments: 17,
      totalTrades,
      avgWinRate: Math.round(avgWin * 1000) / 10,
      pooledWinRate: Math.round((weightedWins / totalTrades) * 1000) / 10,
      enabledCount: enabled.length,
      disabledCount: ruleRows.length - enabled.length,
      bestKey: best.key,
      bestWinRate: Math.round(best.winRate * 1000) / 10,
      worstKey: worst.key,
      worstWinRate: Math.round(worst.winRate * 1000) / 10,
      avgRR: Math.round((ruleRows.reduce((s, r) => s + r.avgRR, 0) / ruleRows.length) * 100) / 100,
      avgPF: Math.round((ruleRows.reduce((s, r) => s + r.profitFactor, 0) / ruleRows.length) * 100) / 100,
    },
    equityCursor: eqRows.length,
  });
}

export async function PATCH(req: Request) {
  await ensureSeeded();
  const body = (await req.json().catch(() => ({}))) as { key?: string; enabled?: boolean };
  if (!body.key) return NextResponse.json({ error: "key required" }, { status: 400 });
  const rows = await db
    .update(rules)
    .set({ enabled: Boolean(body.enabled) })
    .where(eq(rules.key, body.key))
    .returning();
  return NextResponse.json({ rule: rows[0] });
}
