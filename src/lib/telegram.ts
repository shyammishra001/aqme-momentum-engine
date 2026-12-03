import type { SignalRecord } from "@/lib/types";

export interface TelegramResult {
  ok: boolean;
  messageId?: number;
  error?: string;
}

export function buildSignalMessage(s: SignalRecord): string {
  const r = s.research;
  const dir = s.direction === "LONG" ? "🟢 CALL / BUY" : "🔴 PUT / SELL";
  const lines: string[] = [
    `⚡ <b>AQME MOMENTUM SIGNAL</b> · Grade ${s.grade} (${s.score.toFixed(1)}/100)`,
    "",
    `${dir}`,
    `<b>${s.symbol}</b> — ${s.instrument}`,
    `🏷 Sector: ${s.sector} · ${s.type}`,
    `🕒 ${s.marketTime} IST · ${s.sessionDay}`,
    "",
    `💰 Entry: <code>${s.entry.toFixed(2)}</code>`,
    `🎯 Target: <code>${s.target.toFixed(2)}</code>`,
    `🛑 Stop loss: <code>${s.stopLoss.toFixed(2)}</code>`,
    `⏱ Horizon: ${s.horizonMin} min · R:R ${r.plan.riskReward.toFixed(2)}`,
    "",
    `📊 5-min move: <b>${s.change5.toFixed(2)}%</b> · 10-min: ${s.change10.toFixed(2)}%`,
    `📦 Volume surge: <b>${s.volumeRatio.toFixed(2)}x</b> average`,
    `📈 VWAP: ${s.vwap.toFixed(2)} (${s.entry >= s.vwap ? "price ABOVE" : "price BELOW"}) · RSI: ${s.rsi.toFixed(1)} (${r.rsi.zone})`,
    "",
    `🧠 <b>Why did it move?</b> ${r.catalyst.label} (${r.catalyst.confidence.toFixed(0)}% confidence)`,
    r.catalyst.hypothesis,
    "",
    `🔎 Evidence:`,
    ...r.catalyst.evidence.slice(0, 4).map((e) => `• ${e}`),
    "",
    `⚠️ ${r.risks[0] ?? "Respect the system stop."}`,
    `📁 Source: ${r.catalyst.source}`,
    "",
    `<i>Autonomous Quant &amp; Telegram Momentum Engine · self-learning weights · educational use only, not investment advice.</i>`,
  ];
  return lines.join("\n");
}

export function buildTestMessage(): string {
  return [
    "✅ <b>AQME Telegram channel connected</b>",
    "",
    "Your Autonomous Quant &amp; Telegram Momentum Engine can now push:",
    "• Direction (CALL/BUY or PUT/SELL)",
    "• Entry, Target, Stop loss &amp; horizon",
    "• Volume surge, VWAP &amp; RSI status",
    "• Root-cause catalyst hypothesis",
    "",
    `<i>Sent at ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</i>`,
  ].join("\n");
}

export async function sendTelegram(token: string, chatId: string, html: string): Promise<TelegramResult> {
  if (!token || !chatId) return { ok: false, error: "Telegram bot token / chat ID not configured." };
  const url = `https://api.telegram.org/bot${token}/sendMessage`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: html, parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout(9000),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; description?: string; result?: { message_id?: number } } | null;
    if (!res.ok || !json?.ok) {
      return { ok: false, error: json?.description ?? `Telegram API HTTP ${res.status}` };
    }
    return { ok: true, messageId: json.result?.message_id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error while contacting Telegram" };
  }
}

export async function verifyTelegram(token: string): Promise<{ ok: boolean; username?: string; error?: string }> {
  if (!token) return { ok: false, error: "No bot token supplied." };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(8000) });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: { username?: string }; description?: string } | null;
    if (!res.ok || !json?.ok) return { ok: false, error: json?.description ?? `HTTP ${res.status}` };
    return { ok: true, username: json.result?.username };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}
