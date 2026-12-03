import { db } from "@/db";
import { settings as settingsTable } from "@/db/schema";
import type { SettingsMap } from "@/lib/types";

export const DEFAULT_SETTINGS: SettingsMap = {
  // Telegram
  telegramBotToken: "",
  telegramChatId: "",
  telegramAutoSend: "on",
  telegramMinScore: "64",
  // GitHub persistence
  githubToken: "",
  githubRepo: "",
  githubBranch: "main",
  githubPath: "signals_log.csv",
  githubAutoCommit: "on",
  githubCommitEvery: "6",
  // Scanner thresholds
  scanMove5: "2.0",
  scanMove10: "3.0",
  scanVolRatio: "2.4",
  scanMinScore: "62",
  scanCooldownMin: "25",
  scanMaxOpen: "60",
  // Autonomy
  autoLearn: "on",
  learnEvery: "5",
  eventRate: "0.45",
};

export const SECRET_KEYS = ["telegramBotToken", "githubToken"] as const;

const ENV_FALLBACK: Record<string, string[]> = {
  telegramBotToken: ["TELEGRAM_BOT_TOKEN"],
  telegramChatId: ["TELEGRAM_CHAT_ID"],
  githubToken: ["GITHUB_TOKEN", "GH_TOKEN"],
  githubRepo: ["GITHUB_REPO"],
  githubBranch: ["GITHUB_BRANCH"],
};

export async function getSettings(): Promise<SettingsMap> {
  const out: SettingsMap = { ...DEFAULT_SETTINGS };
  try {
    const rows = await db.select().from(settingsTable);
    for (const row of rows) out[row.key] = row.value;
  } catch {
    // table not yet created — fall back to defaults/env
  }
  for (const [key, envNames] of Object.entries(ENV_FALLBACK)) {
    if (!out[key]) {
      for (const name of envNames) {
        const v = process.env[name];
        if (v) {
          out[key] = v;
          break;
        }
      }
    }
  }
  return out;
}

export async function saveSettings(patch: SettingsMap): Promise<SettingsMap> {
  for (const [key, value] of Object.entries(patch)) {
    if (!(key in DEFAULT_SETTINGS)) continue;
    const secret = (SECRET_KEYS as readonly string[]).includes(key);
    await db
      .insert(settingsTable)
      .values({ key, value: String(value ?? ""), secret })
      .onConflictDoUpdate({ target: settingsTable.key, set: { value: String(value ?? ""), secret, updatedAt: new Date() } });
  }
  return getSettings();
}

export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 8) return "•".repeat(value.length);
  return `${value.slice(0, 4)}${"•".repeat(8)}${value.slice(-4)}`;
}

/** Client-safe projection: secrets are masked, booleans/numbers stay readable. */
export function publicSettingsView(s: SettingsMap): Record<string, string> {
  const view: Record<string, string> = {};
  for (const [key, value] of Object.entries(s)) {
    view[key] = (SECRET_KEYS as readonly string[]).includes(key) ? maskSecret(value) : value;
  }
  return view;
}

export function configuredFlags(s: SettingsMap) {
  return {
    telegramConfigured: Boolean(s.telegramBotToken && s.telegramChatId),
    githubConfigured: Boolean(s.githubToken && s.githubRepo.includes("/")),
  };
}

export function num(s: SettingsMap, key: string, fallback: number): number {
  const v = Number.parseFloat(s[key] ?? "");
  return Number.isFinite(v) ? v : fallback;
}

export function flag(s: SettingsMap, key: string): boolean {
  const v = (s[key] ?? "").toLowerCase();
  return v === "on" || v === "true" || v === "1" || v === "yes";
}
