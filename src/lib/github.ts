import type { SettingsMap } from "@/lib/types";
import { num } from "@/lib/settings";

export interface GithubConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  path: string;
}

export interface GithubActionResult {
  ok: boolean;
  error?: string;
  sha?: string;
  commitUrl?: string;
  size?: number;
}

export function githubConfigFrom(s: SettingsMap): GithubConfig | null {
  const token = s.githubToken?.trim();
  const full = s.githubRepo?.trim();
  if (!token || !full || !full.includes("/")) return null;
  const [owner, repo] = full.split("/").map((p) => p.trim());
  if (!owner || !repo) return null;
  return {
    token,
    owner,
    repo,
    branch: (s.githubBranch || "main").trim(),
    path: (s.githubPath || "signals_log.csv").trim().replace(/^\/+/, ""),
  };
}

async function gh(url: string, init: RequestInit, token: string) {
  return fetch(url, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(15000),
  });
}

export async function ghReadCsv(cfg: GithubConfig): Promise<{ content: string | null; sha: string | null }> {
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${cfg.path}?ref=${encodeURIComponent(cfg.branch)}`;
  try {
    const res = await gh(url, { method: "GET" }, cfg.token);
    if (res.status === 404) return { content: null, sha: null };
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new Error(body?.message ?? `GitHub HTTP ${res.status}`);
    }
    const json = (await res.json()) as { content?: string; sha?: string; encoding?: string };
    const content = json.content ? Buffer.from(json.content, "base64").toString("utf8") : null;
    return { content, sha: json.sha ?? null };
  } catch (err) {
    throw err instanceof Error ? err : new Error("GitHub read failed");
  }
}

export async function ghCommitCsv(
  cfg: GithubConfig,
  content: string,
  message: string,
  existingSha?: string | null,
): Promise<GithubActionResult> {
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${cfg.path}`;
  try {
    const res = await gh(
      url,
      {
        method: "PUT",
        body: JSON.stringify({
          message,
          content: Buffer.from(content, "utf8").toString("base64"),
          branch: cfg.branch,
          ...(existingSha ? { sha: existingSha } : {}),
        }),
      },
      cfg.token,
    );
    const json = (await res.json().catch(() => null)) as
      | { content?: { sha?: string }; commit?: { sha?: string; html_url?: string }; message?: string }
      | null;
    if (!res.ok) return { ok: false, error: json?.message ?? `GitHub HTTP ${res.status}` };
    return {
      ok: true,
      sha: json?.commit?.sha ?? json?.content?.sha,
      commitUrl: json?.commit?.html_url,
      size: content.length,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "GitHub commit failed" };
  }
}

export interface GithubCommit {
  sha: string;
  short: string;
  message: string;
  date: string;
  url: string;
  author: string;
}

export async function ghListCommits(cfg: GithubConfig, limit = 12): Promise<GithubCommit[]> {
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/commits?path=${encodeURIComponent(
    cfg.path,
  )}&sha=${encodeURIComponent(cfg.branch)}&per_page=${limit}`;
  try {
    const res = await gh(url, { method: "GET" }, cfg.token);
    if (!res.ok) return [];
    const json = (await res.json()) as Array<{
      sha: string;
      html_url: string;
      commit: { message: string; author?: { name?: string; date?: string } };
    }>;
    return json.map((c) => ({
      sha: c.sha,
      short: c.sha.slice(0, 7),
      message: c.commit.message.split("\n")[0],
      date: c.commit.author?.date ?? "",
      url: c.html_url,
      author: c.commit.author?.name ?? "AQME bot",
    }));
  } catch {
    return [];
  }
}

export async function ghRepoInfo(cfg: GithubConfig): Promise<{ ok: boolean; name?: string; visibility?: string; error?: string }> {
  try {
    const res = await gh(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}`, { method: "GET" }, cfg.token);
    const json = (await res.json().catch(() => null)) as { full_name?: string; private?: boolean; message?: string } | null;
    if (!res.ok) return { ok: false, error: json?.message ?? `HTTP ${res.status}` };
    return { ok: true, name: json?.full_name, visibility: json?.private ? "private" : "public" };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

export function autoCommitEvery(s: SettingsMap): number {
  return Math.max(1, Math.round(num(s, "githubCommitEvery", 6)));
}
