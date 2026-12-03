"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Btn, Field, Panel, TextInput, Toggle } from "@/components/ui";
import { getJson, postJson, putJson } from "@/lib/client";

type FormState = Record<string, string>;

interface SettingsResponse {
  settings: FormState;
  flags: { telegramConfigured: boolean; githubConfigured: boolean };
  secrets: string[];
}

const TOGGLES = new Set(["telegramAutoSend", "githubAutoCommit", "autoLearn"]);
const SECRET = new Set(["telegramBotToken", "githubToken"]);

const SCANNER_FIELDS: { key: string; label: string; hint: string }[] = [
  { key: "scanMove5", label: "5-min move threshold (%)", hint: "Minimum displacement in the last 5 one-minute bars to qualify as a momentum burst." },
  { key: "scanMove10", label: "10-min move threshold (%)", hint: "Alternative trigger over a 10-minute window — catches slower institutional builds." },
  { key: "scanVolRatio", label: "Volume surge multiple (x)", hint: "Current 1-min volume vs the trailing 20-minute average. 3x+ is institutional footprint." },
  { key: "scanMinScore", label: "Minimum model score", hint: "Weighted factor score gate (0-100). Below this the burst is logged but no signal is raised." },
  { key: "scanCooldownMin", label: "Per-symbol cooldown (min)", hint: "Prevents re-firing on the same stock while one move is still unfolding." },
  { key: "scanMaxOpen", label: "Max open signals", hint: "Oldest open signals are expired beyond this desk capacity." },
  { key: "eventRate", label: "Market event intensity (%)", hint: "Simulator knob: probability per instrument per minute of a fresh news/burst event." },
];

export default function SettingsPage() {
  const [form, setForm] = useState<FormState>({});
  const [saved, setSaved] = useState<FormState>({});
  const [flags, setFlags] = useState({ telegramConfigured: false, githubConfigured: false });
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await getJson<SettingsResponse>("/api/settings");
      setSaved(res.settings);
      setFlags(res.flags);
      const next: FormState = { ...res.settings };
      for (const k of Object.keys(next)) if (SECRET.has(k)) next[k] = "";
      setForm(next);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    setBusy(true);
    setNote(null);
    try {
      const payload: FormState = {};
      for (const [k, v] of Object.entries(form)) {
        if (SECRET.has(k) && v.trim() === "") continue; // keep stored secret
        payload[k] = v;
      }
      const res = await putJson<SettingsResponse>("/api/settings", payload);
      setSaved(res.settings);
      setFlags(res.flags);
      for (const k of Object.keys(res.settings)) if (SECRET.has(k)) setForm((f) => ({ ...f, [k]: "" }));
      setNote("✅ Configuration saved. Autonomy switches take effect on the next scan cycle.");
    } catch (err) {
      setNote(`⚠️ ${err instanceof Error ? err.message : "save failed"}`);
    } finally {
      setBusy(false);
    }
  };

  const testTelegram = async () => {
    setTesting(true);
    setNote(null);
    try {
      const res = await postJson<{ ok: boolean; username?: string; error?: string; stage?: string }>("/api/telegram/test", {
        token: form.telegramBotToken || undefined,
        chatId: form.telegramChatId || undefined,
      });
      setNote(
        res.ok
          ? `✅ Telegram connected — bot @${res.username ?? "your bot"} delivered a test alert to chat ${form.telegramChatId || saved.telegramChatId}.`
          : `⚠️ Telegram test failed (${res.stage}): ${res.error}`,
      );
    } catch (err) {
      setNote(`⚠️ ${err instanceof Error ? err.message : "telegram test failed"}`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.28em] text-amber-signal/85">Configuration</div>
          <h1 className="font-display text-[26px] font-700 leading-tight tracking-[0.02em] text-chalk">
            Telegram Bot, GitHub Repo &amp; Scanner Thresholds
          </h1>
          <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-fog">
            Secrets are stored server-side in Postgres and are only ever used from API routes — the browser receives a
            masked projection. Values may also come from environment variables
            (<code className="font-mono text-amber-signal">TELEGRAM_BOT_TOKEN</code>,{" "}
            <code className="font-mono text-amber-signal">TELEGRAM_CHAT_ID</code>,{" "}
            <code className="font-mono text-amber-signal">GITHUB_TOKEN</code>,{" "}
            <code className="font-mono text-amber-signal">GITHUB_REPO</code>) which is what Streamlit Cloud uses.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Btn size="md" onClick={() => void load()}>
            reload
          </Btn>
          <Btn variant="primary" size="md" loading={busy} onClick={() => void save()}>
            save configuration
          </Btn>
        </div>
      </div>

      {note && (
        <div className="rounded border border-amber-signal/35 bg-amber-signal/8 px-3 py-2 text-[12px] leading-relaxed text-amber-signal">
          {note}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          kicker="module 03"
          title="Telegram instant push"
          right={<Badge tone={flags.telegramConfigured ? "long" : "short"}>{flags.telegramConfigured ? "configured" : "not configured"}</Badge>}
        >
          <div className="space-y-3.5">
            <Field
              label="Bot token"
              hint={
                <>
                  Stored value: <code className="font-mono text-aqua">{saved.telegramBotToken || "—"}</code>. Create one with{" "}
                  <code className="font-mono">@BotFather</code> → <code className="font-mono">/newbot</code>. Paste a new
                  token only to replace it.
                </>
              }
            >
              <TextInput
                type="password"
                autoComplete="off"
                value={form.telegramBotToken ?? ""}
                placeholder={saved.telegramBotToken ? "•••• configured — paste to replace" : "123456789:AAExxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"}
                onChange={(e) => set("telegramBotToken", e.target.value)}
              />
            </Field>
            <Field label="Chat ID" hint="Personal chat, group or channel ID. For a channel use @channelname or the numeric -100… ID (the bot must be an admin).">
              <TextInput value={form.telegramChatId ?? ""} placeholder="e.g. 512345678 or -1001234567890" onChange={(e) => set("telegramChatId", e.target.value)} />
            </Field>
            <div className="flex items-center justify-between gap-3 rounded border border-line bg-ink-850/60 px-3 py-2.5">
              <div>
                <div className="font-display text-[13px] font-600 tracking-wide text-chalk">Auto-push new signals</div>
                <div className="text-[11px] text-fog">Background trigger — no button press needed.</div>
              </div>
              <Toggle checked={(form.telegramAutoSend ?? "on") === "on"} onChange={(v) => set("telegramAutoSend", v ? "on" : "off")} />
            </div>
            <Field label="Minimum score for auto-push" hint="Manual “Send to Telegram” always works, regardless of this gate.">
              <TextInput type="number" step="1" value={form.telegramMinScore ?? "64"} onChange={(e) => set("telegramMinScore", e.target.value)} />
            </Field>
            <Btn variant="primary" size="md" loading={testing} onClick={() => void testTelegram()}>
              test connection &amp; send alert
            </Btn>
          </div>
        </Panel>

        <Panel
          kicker="module 05"
          title="GitHub CSV persistence"
          right={<Badge tone={flags.githubConfigured ? "long" : "short"}>{flags.githubConfigured ? "configured" : "not configured"}</Badge>}
        >
          <div className="space-y-3.5">
            <Field
              label="Personal access token (fine-grained)"
              hint={
                <>
                  Stored value: <code className="font-mono text-aqua">{saved.githubToken || "—"}</code>. Needs{" "}
                  <em>Contents: Read &amp; Write</em> on the target repo only.
                </>
              }
            >
              <TextInput
                type="password"
                autoComplete="off"
                value={form.githubToken ?? ""}
                placeholder={saved.githubToken ? "•••• configured — paste to replace" : "github_pat_xxxxxxxxxxxx"}
                onChange={(e) => set("githubToken", e.target.value)}
              />
            </Field>
            <Field label="Repository (owner/repo)" hint="The repo that also holds your Streamlit app — the CSV is committed next to app.py.">
              <TextInput value={form.githubRepo ?? ""} placeholder="yourname/aqme-momentum-engine" onChange={(e) => set("githubRepo", e.target.value)} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Branch">
                <TextInput value={form.githubBranch ?? "main"} onChange={(e) => set("githubBranch", e.target.value)} />
              </Field>
              <Field label="CSV path">
                <TextInput value={form.githubPath ?? "signals_log.csv"} onChange={(e) => set("githubPath", e.target.value)} />
              </Field>
            </div>
            <div className="flex items-center justify-between gap-3 rounded border border-line bg-ink-850/60 px-3 py-2.5">
              <div>
                <div className="font-display text-[13px] font-600 tracking-wide text-chalk">Auto-commit</div>
                <div className="text-[11px] text-fog">Commits the merged CSV in the background.</div>
              </div>
              <Toggle checked={(form.githubAutoCommit ?? "on") === "on"} onChange={(v) => set("githubAutoCommit", v ? "on" : "off")} />
            </div>
            <Field label="Commit every N scan cycles">
              <TextInput type="number" step="1" value={form.githubCommitEvery ?? "6"} onChange={(e) => set("githubCommitEvery", e.target.value)} />
            </Field>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Panel kicker="module 01" title="Scanner & momentum detection thresholds">
          <div className="grid gap-3.5 sm:grid-cols-2">
            {SCANNER_FIELDS.map((f) => (
              <Field key={f.key} label={f.label} hint={f.hint}>
                <TextInput type="number" step="0.1" value={form[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} />
              </Field>
            ))}
          </div>
        </Panel>

        <div className="space-y-4">
          <Panel kicker="module 04" title="Self-learning loop">
            <div className="flex items-center justify-between gap-3 rounded border border-line bg-ink-850/60 px-3 py-2.5">
              <div>
                <div className="font-display text-[13px] font-600 tracking-wide text-chalk">Autonomous re-tuning</div>
                <div className="text-[11px] text-fog">Adapts factor weights from resolved outcomes.</div>
              </div>
              <Toggle checked={(form.autoLearn ?? "on") === "on"} onChange={(v) => set("autoLearn", v ? "on" : "off")} />
            </div>
            <div className="mt-3">
              <Field label="Minimum cycles between learning runs" hint="Learning fires as soon as a batch of signals resolves, but never more often than this.">
                <TextInput type="number" step="1" value={form.learnEvery ?? "5"} onChange={(e) => set("learnEvery", e.target.value)} />
              </Field>
            </div>
          </Panel>

          <Panel kicker="safety" title="Secret handling">
            <ul className="space-y-1.5 text-[11.5px] leading-relaxed text-fog">
              <li>• Tokens live in the <code className="font-mono text-chalk">aqme_settings</code> table and in server environment variables only.</li>
              <li>• The browser always receives a masked projection (first 4 + last 4 characters).</li>
              <li>• Telegram and GitHub calls are proxied by API routes, so no key is ever shipped in the client bundle.</li>
              <li>• Saving with an empty secret field keeps the previously stored value.</li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
