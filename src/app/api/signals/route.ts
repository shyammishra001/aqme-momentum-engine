import { listSignals, getStats } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const status = url.searchParams.get("status") ?? "ALL";
    const outcome = url.searchParams.get("outcome") ?? "ALL";
    const symbol = url.searchParams.get("symbol") ?? "";
    const limit = Math.min(300, Number(url.searchParams.get("limit") ?? "60"));
    const [signals, stats] = await Promise.all([
      listSignals({ status, outcome, symbol, limit }),
      getStats(),
    ]);
    return Response.json({ ok: true, signals, stats });
  } catch (err) {
    return Response.json({ ok: false, error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}
