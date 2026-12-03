import { getSettings } from "@/lib/settings";
import { buildTestMessage, sendTelegram, verifyTelegram } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { token?: string; chatId?: string; verifyOnly?: boolean };
  const s = await getSettings();
  const token = (body.token ?? "").trim() || s.telegramBotToken;
  const chatId = (body.chatId ?? "").trim() || s.telegramChatId;
  if (!token) return Response.json({ ok: false, error: "No bot token supplied." }, { status: 400 });
  const me = await verifyTelegram(token);
  if (!me.ok) return Response.json({ ok: false, stage: "getMe", error: me.error });
  if (body.verifyOnly) return Response.json({ ok: true, stage: "getMe", username: me.username });
  if (!chatId) return Response.json({ ok: false, stage: "send", error: "Bot is valid but no Chat ID supplied." });
  const res = await sendTelegram(token, chatId, buildTestMessage());
  return Response.json({ ok: res.ok, stage: "send", username: me.username, error: res.error, messageId: res.messageId });
}
