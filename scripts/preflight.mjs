#!/usr/bin/env node
/**
 * preflight.mjs
 *
 * `npm run preflight`. Runs the quick PR checks that fail most often, on this
 * machine, before a push. scripts/git-hooks/pre-push runs it too. It only picks
 * and runs existing commands, so each rule still has one implementation.
 *
 * Checks are chosen from the files changed against origin/main. A commit that
 * passed is remembered in the git directory, so pushing it does not repeat the run.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = /^(client\/src|server|shared|tests|scripts)\/.*\.(ts|tsx|mts|mjs)$/;
const TYPESCRIPT = /\.(ts|tsx|mts)$|^tsconfig.*\.json$|^package(-lock)?\.json$/;
const TRANSLATION_CHECK = /^scripts\/(?:lib\/|audit-)?i18n-/;

// Arguments for this Node binary. `node --run` starts a package.json script without npm or a shell of our own.
const packageScript = (script, ...args) => ["--run", script, ...(args.length ? ["--", ...args] : [])];

/** The checks a set of changed files needs, slowest first so they overlap. */
export function selectChecks(changedFiles, base) {
  const source = changedFiles.filter((file) => SOURCE.test(file));
  const checks = [];
  if (changedFiles.some((file) => TYPESCRIPT.test(file))) {
    checks.push(
      { name: "Test type-check", args: packageScript("check:tests") },
      { name: "Type-check", args: packageScript("check") },
      {
        name: "Architecture ratchet",
        args: ["scripts/audit-architecture-ratchet.mjs", "--compare-ref", base],
      },
      { name: "Raw SQL review", args: packageScript("check:raw-sql") },
      { name: "No type escapes", args: packageScript("audit:type-escapes") }
    );
  }
  if (changedFiles.some((file) => file.startsWith("server/") || file === "config/route-access-manifest.json")) {
    checks.push({
      name: "Route access coverage",
      args: packageScript("verify:route-access-coverage"),
      env: { DATABASE_URL: "" },
    });
  }
  if (changedFiles.some((file) => file.startsWith("client/src/") || TRANSLATION_CHECK.test(file))) {
    checks.push(
      { name: "Translation coverage", args: packageScript("audit:i18n-coverage") },
      { name: "Translation wording", args: packageScript("audit:i18n-terminology") }
    );
  }
  if (source.length > 0) {
    checks.push({
      name: "Lint changed files",
      args: ["node_modules/eslint/bin/eslint.js", "--max-warnings", "0", "--no-warn-ignored", ...source],
    });
  }
  checks.push(
    {
      name: "Release note",
      args: ["--test", "tests/ci-release-version.node.test.mjs"],
      env: { RELEASE_BASE_SHA: base },
    },
    { name: "Format changed files", args: packageScript("format:check:changed", "--base", base) },
    { name: "Shared helpers", args: ["scripts/audit-shared-helpers.mjs", "--compare-ref", base] },
    { name: "Source file line policy", args: ["--test", "tests/file-line-policy.node.test.mjs"] },
    { name: "Layering debt", args: packageScript("audit:layering-debt") },
    { name: "Code shape", args: packageScript("audit:code-shape") },
    { name: "UI unification", args: packageScript("audit:ui-unification") },
    { name: "Documentation index", args: packageScript("audit:doc-index") },
    { name: "Write route coverage", args: packageScript("audit:write-routes") },
    { name: "Write route evidence", args: packageScript("audit:write-evidence") },
    { name: "Write validation", args: packageScript("audit:write-validation") },
    { name: "Environment docs", args: packageScript("verify:env-docs") },
    { name: "Toolchain", args: packageScript("audit:toolchain") }
  );
  return checks;
}

function git(...args) {
  return execFileSync("git", args, { cwd: projectRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function stop(message) {
  console.error(`preflight: ${message}`);
  process.exit(1);
}

function runCheck({ name, args, env }) {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: projectRoot, env: { ...process.env, ...env } });
    let output = "";
    const collect = (chunk) => (output += chunk);
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    const finish = (ok) => {
      console.log(`${ok ? "PASS" : "FAIL"} ${name} (${Math.round((Date.now() - started) / 1000)}s)`);
      resolve({ name, ok, output });
    };
    child.on("error", (error) => {
      output += error.message;
      finish(false);
    });
    child.on("close", (code) => finish(code === 0));
  });
}

async function runAll(checks) {
  // The type checkers need up to about 4 GB each, so limit by memory as well as cores.
  const workers = Math.max(1, Math.min(4, os.availableParallelism(), Math.floor(os.totalmem() / 4e9)));
  const queue = [...checks];
  const results = [];
  const worker = async () => {
    while (queue.length > 0) results.push(await runCheck(queue.shift()));
  };
  await Promise.all(Array.from({ length: workers }, worker));
  return results;
}

async function main() {
  const wantedNode = readFileSync(path.join(projectRoot, ".nvmrc"), "utf8").trim();
  if (process.versions.node.split(".")[0] !== wantedNode.split(".")[0]) {
    stop(`this repository needs Node ${wantedNode}, but this is ${process.versions.node}. Switch, then run npm ci.`);
  }
  if (!existsSync(path.join(projectRoot, "node_modules/eslint"))) stop("dependencies are missing. Run npm ci first.");

  try {
    git("fetch", "--quiet", "origin", "main");
  } catch {
    stop("could not fetch origin/main; the mandatory agent guard needs the current base.");
  }
  const head = git("rev-parse", "HEAD");
  // Compare with where this branch left main, so other people's changes are not blamed on it.
  const base = git("merge-base", "origin/main", "HEAD");
  if (head === base) {
    console.log("preflight: no commits to check.");
    return;
  }
  const behind = Number(git("rev-list", "--count", `${head}..origin/main`));
  if (behind > 0) console.log(`preflight: note that this branch is ${behind} commit(s) behind main.`);

  // Always protect the exact commit, even when a previous full preflight was cached.
  if (git("status", "--porcelain", "--untracked-files=no")) stop("commit or stash your changes first.");
  const guard = await runCheck({ name: "Mandatory agent guard", args: ["scripts/agent-guard.mjs", "--compare-ref", base] });
  if (!guard.ok) {
    console.error(guard.output);
    stop("mandatory agent guard failed; fix source size, architecture and release note violations.");
  }

  const passedFile = path.resolve(projectRoot, git("rev-parse", "--git-path", "preflight-passed"));
  const passKey = `${head} ${base}`;
  if (existsSync(passedFile) && readFileSync(passedFile, "utf8").trim() === passKey) {
    console.log(`preflight: ${head.slice(0, 9)} already passed.`);
    return;
  }

  const changed = git("diff", "--name-only", "--diff-filter=ACMR", base, head).split("\n").filter(Boolean);
  const results = await runAll(selectChecks(changed, base));
  const failed = results.filter((result) => !result.ok);
  for (const { name, output } of failed) {
    console.error(`\n===== ${name} =====\n${output.trim().split("\n").slice(-60).join("\n")}`);
  }
  if (failed.length > 0) stop(`${failed.length} check(s) failed: ${failed.map(({ name }) => name).join(", ")}.`);
  writeFileSync(passedFile, `${passKey}\n`);
  console.log(`preflight: all ${results.length} checks passed. The full test suites still run on GitHub.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
