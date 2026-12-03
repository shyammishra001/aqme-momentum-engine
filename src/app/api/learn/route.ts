import { listLearningRuns, listWeights, getStats, resolvedSamples } from "@/lib/repo";
import { runLearning } from "@/lib/pipeline";
import { DEFAULT_WEIGHTS, FACTOR_DEFS } from "@/lib/learning";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const samples = await resolvedSamples(200);
    if (samples.length === 0) {
      return Response.json({
        ok: false,
        error: "Nothing to learn from yet — signals must resolve against target/stop first.",
      });
    }
    const note = await runLearning(samples, false);
    const [weights, runs, stats] = await Promise.all([listWeights(), listLearningRuns(20), getStats()]);
    return Response.json({ ok: true, note, weights, runs, stats, defs: FACTOR_DEFS, defaults: DEFAULT_WEIGHTS });
  } catch (err) {
    return Response.json({ ok: false, error: err instanceof Error ? err.message : "learning failed" }, { status: 500 });
  }
}
