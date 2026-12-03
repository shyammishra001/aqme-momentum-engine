import { runScan } from "@/lib/pipeline";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { cycles?: number };
    const cycles = Math.min(12, Math.max(1, Number(body?.cycles) || 1));
    const out = await runScan(cycles);
    return Response.json({ ok: true, ...out });
  } catch (err) {
    const message = err instanceof Error ? err.message : "scan failed";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
