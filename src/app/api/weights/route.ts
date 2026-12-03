import { getStats, listLearningRuns, listWeights } from "@/lib/repo";
import { DEFAULT_WEIGHTS, FACTOR_DEFS } from "@/lib/learning";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [weights, runs, stats] = await Promise.all([listWeights(), listLearningRuns(24), getStats()]);
    return Response.json({ ok: true, weights, runs, stats, defaults: DEFAULT_WEIGHTS, defs: FACTOR_DEFS });
  } catch (err) {
    return Response.json({ ok: false, error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}
