import type { SignalRecord } from "@/lib/types";

export const CSV_COLUMNS = [
  "id",
  "created_at_ist",
  "market_time",
  "session_day",
  "symbol",
  "instrument",
  "sector",
  "instrument_type",
  "direction",
  "call",
  "entry",
  "target",
  "stop_loss",
  "horizon_min",
  "risk_reward",
  "change_5min_pct",
  "change_10min_pct",
  "volume_surge_x",
  "vwap",
  "rsi_14",
  "rsi_zone",
  "score",
  "grade",
  "catalyst_type",
  "catalyst_label",
  "catalyst_confidence",
  "hypothesis",
  "risk_note",
  "status",
  "outcome",
  "outcome_pct",
  "telegram_sent",
  "github_commit",
  "adaptive_weights",
] as const;

function esc(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function signalToRow(s: SignalRecord, weights?: Record<string, number>): string {
  const r = s.research;
  const w = weights ? JSON.stringify(weights) : "";
  return [
    s.id,
    s.createdAt,
    s.marketTime,
    s.sessionDay,
    s.symbol,
    s.instrument,
    s.sector,
    s.type,
    s.direction,
    s.call,
    s.entry.toFixed(2),
    s.target.toFixed(2),
    s.stopLoss.toFixed(2),
    s.horizonMin,
    r.plan.riskReward.toFixed(2),
    s.change5.toFixed(2),
    s.change10.toFixed(2),
    s.volumeRatio.toFixed(2),
    s.vwap.toFixed(2),
    s.rsi.toFixed(1),
    r.rsi.zone,
    s.score.toFixed(2),
    s.grade,
    r.catalyst.type,
    r.catalyst.label,
    r.catalyst.confidence.toFixed(1),
    r.catalyst.hypothesis,
    r.risks[0] ?? "",
    s.status,
    s.outcome ?? "",
    s.outcomePct?.toFixed(2) ?? "",
    s.telegramSent ? "yes" : "no",
    s.githubCommit ?? "",
    w,
  ]
    .map(esc)
    .join(",");
}

export function buildCsv(rows: SignalRecord[], weights?: Record<string, number>): string {
  return [CSV_COLUMNS.join(","), ...rows.map((r) => signalToRow(r, weights))].join("\n") + "\n";
}

/** Minimal RFC4180-ish parser used to merge the remote GitHub copy with local rows. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") field += ch;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Keep the remote history and append any local rows that are not already committed. */
export function mergeCsv(remote: string | null, localRows: SignalRecord[], weights?: Record<string, number>): {
  csv: string;
  added: number;
  total: number;
} {
  const remoteRows = remote ? parseCsv(remote) : [];
  const header = remoteRows.length ? remoteRows[0].join(",") : CSV_COLUMNS.join(",");
  const body = remoteRows.slice(1).map((r) => r.map(esc).join(","));
  const seen = new Set<string>();
  for (const r of body) {
    const cells = r.split(",");
    seen.add(`${cells[0]}|${cells[4]}`);
  }
  let added = 0;
  for (const s of localRows) {
    const key = `${s.id}|${s.symbol}`;
    if (seen.has(key)) continue;
    body.push(signalToRow(s, weights));
    seen.add(key);
    added += 1;
  }
  return { csv: [header, ...body].join("\n") + "\n", added, total: body.length };
}

export function countCsvRows(csv: string): number {
  const rows = parseCsv(csv);
  return Math.max(0, rows.length - 1);
}
