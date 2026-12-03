import { getEngine } from "@/lib/simulator";
import { listCycles, listSignals, getStats } from "@/lib/repo";
import { getSettings, configuredFlags, publicSettingsView } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Read-only market snapshot (does not advance the simulated clock). */
export async function GET() {
  try {
    const engine = getEngine();
    const quotes = engine.quotes();
    const movers = quotes
      .filter((q) => q.type === "EQUITY")
      .sort((a, b) => Math.abs(b.change5) * b.volumeRatio - Math.abs(a.change5) * a.volumeRatio)
      .slice(0, 24);
    const s = await getSettings();
    const [signals, stats, cycles] = await Promise.all([
      listSignals({ limit: 12 }),
      getStats(),
      listCycles(10),
    ]);
    return Response.json({
      ok: true,
      marketTime: engine.marketTime,
      sessionDay: engine.sessionDay,
      cycle: engine.cycle,
      universeSize: engine.states.size,
      breadth: Number((engine.breadth * 100).toFixed(1)),
      advancing: engine.advancing,
      declining: engine.declining,
      vix: engine.vix,
      indices: engine.indexQuotes(),
      movers,
      tape: engine.tape.slice(0, 16),
      signals,
      stats,
      cycles,
      config: { ...configuredFlags(s), view: publicSettingsView(s) },
    });
  } catch (err) {
    return Response.json({ ok: false, error: err instanceof Error ? err.message : "failed" }, { status: 500 });
  }
}
