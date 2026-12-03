import { getSettings, num } from "@/lib/settings";
import { ghListCommits, ghReadCsv, ghRepoInfo, githubConfigFrom } from "@/lib/github";
import { syncToGithub } from "@/lib/pipeline";
import { allSignalsForCsv, countUnsynced } from "@/lib/repo";
import { countCsvRows } from "@/lib/csv";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSettings();
  const cfg = githubConfigFrom(s);
  const pending = await countUnsynced();
  const rows = await allSignalsForCsv(5000);
  if (!cfg) {
    return Response.json({
      ok: true,
      configured: false,
      pending,
      localRows: rows.length,
      autoCommit: s.githubAutoCommit === "on",
      commitEvery: num(s, "githubCommitEvery", 6),
    });
  }
  const [info, remote, commits] = await Promise.all([
    ghRepoInfo(cfg),
    ghReadCsv(cfg).catch(() => ({ content: null, sha: null })),
    ghListCommits(cfg, 10),
  ]);
  return Response.json({
    ok: true,
    configured: true,
    repo: `${cfg.owner}/${cfg.repo}`,
    branch: cfg.branch,
    path: cfg.path,
    repoInfo: info,
    remoteRows: remote.content ? countCsvRows(remote.content) : 0,
    remoteSha: remote.sha,
    remotePreview: remote.content ? remote.content.split("\n").slice(0, 12).join("\n") : null,
    commits,
    pending,
    localRows: rows.length,
    autoCommit: s.githubAutoCommit === "on",
    commitEvery: num(s, "githubCommitEvery", 6),
  });
}

export async function POST() {
  const result = await syncToGithub(true);
  const s = await getSettings();
  const cfg = githubConfigFrom(s);
  const commits = cfg ? await ghListCommits(cfg, 10) : [];
  return Response.json({ ok: !result.toLowerCase().includes("failed"), message: result, commits });
}
