import { getSignal, markTelegram } from "@/lib/repo";
import { getSettings } from "@/lib/settings";
import { buildSignalMessage, sendTelegram } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const sig = await getSignal(Number(id));
  if (!sig) return Response.json({ ok: false, error: "signal not found" }, { status: 404 });
  const s = await getSettings();
  if (!s.telegramBotToken || !s.telegramChatId) {
    return Response.json(
      { ok: false, error: "Telegram is not configured. Add your Bot Token and Chat ID in Settings first." },
      { status: 400 },
    );
  }
  const res = await sendTelegram(s.telegramBotToken, s.telegramChatId, buildSignalMessage(sig));
  await markTelegram(sig.id, res.ok, res.ok ? null : res.error ?? "unknown error");
  return Response.json({
    ok: res.ok,
    error: res.error,
    messageId: res.messageId,
    preview: buildSignalMessage(sig),
  });
}
