import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { rules, signals } from "@/db/schema";
import { ensureSeeded } from "@/lib/seed";
import { evaluateOpen } from "@/lib/engine";

export const dynamic = "force-dynamic";

async function payload() {
  const ruleRows = await db.select().from(rules).orderBy(rules.num);
  const log = await db
    .select()
    .from(signals)
    .orderBy(desc(signals.createdAt))
    .limit(120);

  const wins = log.filter((s) => s.status === "WIN").length;
  const losses = log.filter((s) => s.status === "LOSS").length;
  const open = log.filter((s) => s.status === "OPEN").length;
  const settled = wins + losses;

  return {
    rules: ruleRows,
    log,
    stats: {
      wins,
      losses,
      open,
      settled,
      winRate: settled ? Math.round((wins / settled) * 1000) / 10 : 0,
      payoff: losses ? Math.round((wins / losses) * 100) / 100 : wins,
      expectancy: settled
        ? Math.round(((wins / settled) * 2.1 - (losses / settled) * 1) * 100) / 100
        : 0,
    },
    weights: ruleRows.map((r) => ({
      key: r.key,
      name: r.name,
      weight: r.weight,
      winRate: r.winRate,
      enabled: r.enabled,
      drift: Math.round((r.weight - 1) * 100) / 100,
    })),
  };
}

export async function GET() {
  await ensureSeeded();
  return NextResponse.json(await payload());
}

export async function POST() {
  await ensureSeeded();
  const result = await evaluateOpen();
  return NextResponse.json({ result, ...(await payload()) });
}

export async function PATCH(req: Request) {
  await ensureSeeded();
  const body = (await req.json().catch(() => ({}))) as { key?: string; weight?: number };
  if (!body.key) return NextResponse.json({ error: "key required" }, { status: 400 });
  const rows = await db
    .update(rules)
    .set({ weight: Math.max(0.3, Math.min(2.5, Number(body.weight) || 1)) })
    .where(eq(rules.key, body.key))
    .returning();
  return NextResponse.json({ rule: rows[0] });
}
