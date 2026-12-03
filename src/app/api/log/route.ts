import { NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/seed";
import { logRows, toCSV } from "@/lib/engine";

export const dynamic = "force-dynamic";

/** signals_log.csv — the exact file github_logger.py commits to the repo. */
export async function GET() {
  await ensureSeeded();
  const rows = await logRows(500);
  const csv = toCSV(rows);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="signals_log.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
