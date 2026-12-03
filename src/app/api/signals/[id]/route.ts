import { getSignal } from "@/lib/repo";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const sig = await getSignal(Number(id));
  if (!sig) return Response.json({ ok: false, error: "signal not found" }, { status: 404 });
  return Response.json({ ok: true, signal: sig });
}
