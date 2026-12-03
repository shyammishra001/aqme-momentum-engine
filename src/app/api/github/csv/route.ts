import { localCsv } from "@/lib/pipeline";
import { loadWeights, weightsAsMap } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const weights = weightsAsMap(await loadWeights());
    const csv = await localCsv(weights);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="signals_log.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return Response.json({ ok: false, error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}
