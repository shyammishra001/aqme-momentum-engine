import { DEFAULT_SETTINGS, configuredFlags, getSettings, publicSettingsView, saveSettings, SECRET_KEYS } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSettings();
  return Response.json({
    ok: true,
    settings: publicSettingsView(s),
    flags: configuredFlags(s),
    keys: Object.keys(DEFAULT_SETTINGS),
    secrets: SECRET_KEYS as unknown as string[],
  });
}

export async function PUT(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const patch: Record<string, string> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (!(key in body)) continue;
    const value = String(body[key] ?? "");
    // never overwrite a stored secret with its own masked projection
    if ((SECRET_KEYS as readonly string[]).includes(key) && value.includes("•")) continue;
    patch[key] = value.trim();
  }
  const next = await saveSettings(patch);
  return Response.json({ ok: true, settings: publicSettingsView(next), flags: configuredFlags(next) });
}
