import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const manifest = "client/src/lib/releaseHistory.json";
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const history = JSON.parse(readFileSync(manifest, "utf8"));
const last = git("log", "--first-parent", "-1", "--format=%H", "--", manifest);
if (!last) throw new Error("Release baseline missing");
const pending = git("rev-list", "--first-parent", "--reverse", last + "..HEAD").split("\n").filter(Boolean);
for (const sha of pending) {
  const [major, minor, patch] = history[0].version.split(".").map(Number);
  const subject = git("show", "-s", "--format=%s", sha).replace(/\[skip ci\]|\[ci skip\]/gi, "").trim();
  const feature = /^feat(?:\(|:|!)/i.test(subject);
  history.unshift({
    version: feature ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`,
    date: git("show", "-s", "--format=%cs", sha),
    changes: [subject || "Application maintenance"],
  });
}
if (pending.length) writeFileSync(manifest, JSON.stringify(history, null, 2) + "\n");
