import { execFileSync } from "node:child_process";

export function git(root, args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 128 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

export function historyReport(root, tracked, limit = 300) {
  const raw = git(root, ["log", "-n", String(limit), "--no-merges", "--format=%x1e%H", "--name-only", "-z", "--no-renames"]);
  const counts = new Map(), pairs = new Map();
  let commits = 0, broadCommitsSkipped = 0;
  for (const chunk of raw.split("\x1e").slice(1)) {
    commits++;
    const paths = [...new Set(chunk.split("\0").slice(1).map((s) => s.replace(/^\n+/, "")).filter((s) => tracked.has(s)))].sort();
    for (const file of paths) counts.set(file, (counts.get(file) ?? 0) + 1);
    if (paths.length > 60) { broadCommitsSkipped++; continue; }
    for (let i = 0; i < paths.length; i++) for (let j = i + 1; j < paths.length; j++) {
      const key = JSON.stringify([paths[i], paths[j]]);
      pairs.set(key, (pairs.get(key) ?? 0) + 1);
    }
  }
  return { commits, broadCommitsSkipped, fileChurn: [...counts].map(([file, changes]) => ({ file, changes })).sort((a,b) => b.changes-a.changes || a.file.localeCompare(b.file)), coChanges: [...pairs].filter(([,n]) => n >= 3).map(([key, changes]) => ({ files: JSON.parse(key), changes })).sort((a,b) => b.changes-a.changes || a.files.join().localeCompare(b.files.join())) };
}
