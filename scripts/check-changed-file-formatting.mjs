#!/usr/bin/env node
/**
 * Checks Prettier formatting on exactly the files CI will check.
 *
 * `npm run format:check` checks the whole of client/src, server and shared,
 * which has hundreds of pre-existing failures and so is never run. CI checks
 * only the files a change touches — and for a while the two CI jobs disagreed
 * about which directories that meant, so three unformatted test files reached
 * the parity job because the main workflow had never looked at them.
 *
 * This runs the same selection as both jobs: the files changed against the
 * merge base with the default branch, under the same directories and
 * extensions. Run it before pushing and CI's formatting step cannot surprise
 * you.
 *
 * Usage: npm run format:check:changed [-- --base <ref>]
 */
import { execFileSync, spawnSync } from "node:child_process";

const DIRECTORIES = ["client/src", "server", "shared", "tests", "scripts"];
const EXTENSIONS = /\.(ts|tsx|css|mjs)$/;

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

function resolveBase() {
  const flag = process.argv.indexOf("--base");
  if (flag !== -1 && process.argv[flag + 1]) return process.argv[flag + 1];

  // The merge base, not the tip: comparing against the tip of the default
  // branch reports every file someone else changed as if this branch had
  // touched it.
  for (const candidate of ["origin/main", "main"]) {
    try {
      return git(["merge-base", candidate, "HEAD"]).trim();
    } catch {
      // Try the next candidate; a shallow clone may have neither.
    }
  }
  throw new Error("No base to compare against: fetch origin/main or pass --base <ref>.");
}

const base = resolveBase();
const changed = git(["diff", "--name-only", "-z", "--diff-filter=ACMR", base, "HEAD", "--", ...DIRECTORIES])
  .split("\0")
  .filter((line) => line && EXTENSIONS.test(line));

if (changed.length === 0) {
  console.log(`No changed source files require formatting checks (base ${base.slice(0, 9)}).`);
  process.exit(0);
}

console.log(`Checking formatting for ${changed.length} changed source file(s) against ${base.slice(0, 9)}:`);
for (const file of changed) console.log(` - ${file}`);

try {
  execFileSync(process.execPath, ["node_modules/prettier/bin/prettier.cjs", "--check", ...changed], {
    stdio: "inherit",
  });
} catch {
  // Show an actionable formatting diff without modifying the checkout or the check result.
  const cli = "node_modules/prettier/bin/prettier.cjs";
  const options = { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 };
  const list = spawnSync(process.execPath, [cli, "--list-different", ...changed], options);
  const files = new Set((list.stdout || "").split("\n"));
  for (const file of changed.filter((name) => files.has(name)).slice(0, 20)) {
    const formatted = spawnSync(process.execPath, [cli, file], options);
    if (formatted.status !== 0) continue;
    const diff = spawnSync("git", ["diff", "--no-index", "--unified=0", "--", file, "-"], {
      ...options,
      input: formatted.stdout,
    });
    if (diff.status === 1) console.error(diff.stdout.slice(0, 24000));
  }
  console.error("\nRun the same list through `prettier --write` to fix, then re-run this check.");
  process.exit(1);
}
