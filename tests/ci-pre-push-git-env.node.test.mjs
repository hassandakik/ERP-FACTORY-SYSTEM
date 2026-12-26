import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("checks run by the push hook cannot write to the repository being pushed", () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "pre-push-env-"));
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const git = (...args) => execFileSync("git", args, { cwd: directory, encoding: "utf8", env }).trim();
  try {
    git("init", "-q", "-b", "main");
    git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "start", "--allow-empty");
    mkdirSync(path.join(directory, "scripts"));
    writeFileSync(
      path.join(directory, "scripts/preflight.mjs"),
      'import { writeFileSync } from "node:fs";\nwriteFileSync("seen.json", JSON.stringify(process.env));\n'
    );
    cpSync(path.join(root, "scripts/git-hooks/pre-push"), path.join(directory, "pre-push"));
    const head = git("rev-parse", "HEAD");
    const gitEnv = { GIT_DIR: path.join(directory, ".git"), GIT_WORK_TREE: directory };
    const result = spawnSync("bash", ["pre-push"], {
      cwd: directory,
      encoding: "utf8",
      env: { ...env, ...gitEnv, SKIP_TSC_CHECK: "0" },
      input: `refs/heads/x ${head} refs/heads/x ${"0".repeat(40)}\n`,
    });
    assert.equal(result.status, 0, result.stderr);
    const seen = JSON.parse(readFileSync(path.join(directory, "seen.json"), "utf8"));
    assert.equal(seen.GIT_DIR, undefined);
    assert.equal(seen.GIT_WORK_TREE, undefined);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
