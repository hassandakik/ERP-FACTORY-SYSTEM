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

const npmRun = (script, ...args) => ["npm", "run", "--silent", script, ...(args.length ? ["--", ...args] : [])];

/** The checks a set of changed files needs, slowest first so they overlap. */
export function selectChecks(changedFiles, base) {
  const source = changedFiles.filter((file) => SOURCE.test(file));
  const checks = [];
  if (changedFiles.some((file) => TYPESCRIPT.test(file))) {
    checks.push(
      { name: "Test type-check", command: npmRun("check:tests") },
      { name: "Type-check", command: npmRun("check") },
      {
        name: "Architecture ratchet",
        command: ["node", "scripts/audit-architecture-ratchet.mjs", "--compare-ref", base],
      },
      { name: "Raw SQL review", command: npmRun("check:raw-sql") },
      { name: "No type escapes", command: npmRun("audit:type-escapes") }
    );
  }
  if (changedFiles.some((file) => file.startsWith("server/") || file === "config/route-access-manifest.json")) {
    checks.push({
      name: "Route access coverage",
      command: npmRun("verify:route-access-coverage"),
      env: { DATABASE_URL: "" },
    });
  }
  if (source.length > 0) {
    checks.push({
      name: "Lint changed files",
      command: ["node", "node_modules/eslint/bin/eslint.js", "--max-warnings", "0", "--no-warn-ignored", ...source],
    });
  }
  checks.push(
    {
      name: "ERP version entry",
      command: ["node", "--test", "tests/ci-release-version.node.test.mjs"],
      env: { RELEASE_BASE_SHA: base },
    },
    { name: "Format changed files", command: npmRun("format:check:changed", "--base", base) },
    { name: "Shared helpers", command: ["node", "scripts/audit-shared-helpers.mjs", "--compare-ref", base] },
    { name: "Source file line policy", command: ["node", "--test", "tests/file-line-policy.node.test.mjs"] },
    { name: "Layering debt", command: npmRun("audit:layering-debt") },
    { name: "UI unification", command: npmRun("audit:ui-unification") },
    { name: "Documentation index", command: npmRun("audit:doc-index") },
    { name: "Write route coverage", command: npmRun("audit:write-routes") },
    { name: "Write route evidence", command: npmRun("audit:write-evidence") },
    { name: "Write validation", command: npmRun("audit:write-validation") },
    { name: "Environment docs", command: npmRun("verify:env-docs") },
    { name: "Toolchain", command: npmRun("audit:toolchain") }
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

function runCheck({ name, command, env }) {
  const started = Date.now();
  return new Promise((resolve) => {
    const [bin, ...args] = command;
    const isNode = bin === "node";
    const child = spawn(isNode ? process.execPath : bin, args, {
      cwd: projectRoot,
      env: { ...process.env, ...env },
      shell: !isNode && process.platform === "win32",
    });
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
    console.warn("preflight: could not fetch origin/main, so comparing with the last known copy.");
  }
  const head = git("rev-parse", "HEAD");
  const base = git("rev-parse", "origin/main");
  if (head === base) {
    console.log("preflight: no commits to check.");
    return;
  }
  const behind = Number(git("rev-list", "--count", `${head}..${base}`));
  if (behind > 0) {
    stop(
      `this branch is ${behind} commit(s) behind main. Run "git merge origin/main", keep main's release entries, ` +
        "use the next free version for yours, then try again."
    );
  }

  const passedFile = path.resolve(projectRoot, git("rev-parse", "--git-path", "preflight-passed"));
  const passKey = `${head} ${base}`;
  if (existsSync(passedFile) && readFileSync(passedFile, "utf8").trim() === passKey) {
    console.log(`preflight: ${head.slice(0, 9)} already passed.`);
    return;
  }

  // The checks read the working tree, so it has to match the commit being pushed.
  if (git("status", "--porcelain", "--untracked-files=no")) stop("commit or stash your changes first.");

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
