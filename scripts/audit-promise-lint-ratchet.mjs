#!/usr/bin/env node
/**
 * audit-promise-lint-ratchet.mjs
 *
 * `npm run lint:promises`. Type-aware lint for unhandled promises, which the
 * main lint (npm run lint, no type information) cannot see:
 *
 *   @typescript-eslint/no-floating-promises  a promise that is neither awaited,
 *                                            returned, .catch()-ed nor marked `void`
 *   @typescript-eslint/no-misused-promises   a promise where a boolean or a
 *                                            void callback is expected (if (p),
 *                                            onClick={async () => ...} where the
 *                                            handler's rejection is dropped)
 *
 * Both need the type checker, so this runs ESLint over server/ and client/src
 * (tests excluded, as tsconfig.json excludes them) with typescript-eslint's
 * project service, separately from the zero-findings main lint. The codebase
 * had violations when the rules arrived, so the promise-lint-ratchet section of
 * config/ratchets.json holds the exact per-file, per-rule count on that day.
 * The gate fails when a file's count for a rule rises above its baseline or a
 * file that is not in the baseline has any finding; when a count falls it asks
 * for the baseline to be lowered and still passes. Inline eslint-disable
 * comments stay forbidden (noInlineConfig), as in the main lint.
 *
 * Usage:
 *   npm run lint:promises
 *   node scripts/audit-promise-lint-ratchet.mjs --changed [base]
 *     the fast loop: lints only the files changed against base (default
 *     origin/main, plus uncommitted and untracked files) and holds them to
 *     their baseline. The type program is still built once (~30 s).
 *   node scripts/audit-promise-lint-ratchet.mjs --files server/foo.ts client/src/bar.tsx
 *     lints only those files and prints their findings (no ratchet).
 *   UPDATE_PROMISE_LINT_BASELINE=1 npm run lint:promises
 *     records a drawdown. It refuses while any regression exists, so it cannot
 *     make a regression pass.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { loadESLint } from "eslint";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";

import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTION = "promise-lint-ratchet";

export const PROMISE_RULES = ["@typescript-eslint/no-floating-promises", "@typescript-eslint/no-misused-promises"];

/** The flat config for this lane: only the promise rules, with type information from tsconfig.json. */
export function promiseLintConfig(root = projectRoot, project = ["./tsconfig.json"]) {
  return [
    {
      ignores: ["**/*.test.ts", "**/*.test.tsx", "**/*.d.ts", "server/vite.ts"],
    },
    {
      files: ["**/*.ts", "**/*.tsx"],
      linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "off" },
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { project, tsconfigRootDir: root },
      },
      plugins: { "@typescript-eslint": tseslint.plugin },
      rules: Object.fromEntries(PROMISE_RULES.map((rule) => [rule, "error"])),
    },
  ];
}

/** { rule: { file: count } } from ESLint results, with repository-relative paths. */
export function countFindings(results, root = projectRoot) {
  const counts = Object.fromEntries(PROMISE_RULES.map((rule) => [rule, {}]));
  for (const result of results) {
    const file = path.relative(root, result.filePath).split(path.sep).join("/");
    for (const message of result.messages) {
      if (message.fatal) throw new Error(`${file}: ${message.message}`);
      if (!counts[message.ruleId]) continue;
      counts[message.ruleId][file] = (counts[message.ruleId][file] ?? 0) + 1;
    }
  }
  for (const rule of PROMISE_RULES) {
    counts[rule] = Object.fromEntries(Object.entries(counts[rule]).sort(([a], [b]) => a.localeCompare(b)));
  }
  return counts;
}

export function compare(baseline, actual) {
  const regressions = [];
  const drawdowns = [];
  for (const rule of PROMISE_RULES) {
    const base = baseline?.[rule] ?? {};
    const now = actual[rule] ?? {};
    for (const [file, count] of Object.entries(now)) {
      const allowed = base[file] ?? 0;
      if (count > allowed) regressions.push({ rule, file, baseline: allowed, actual: count });
    }
    for (const [file, allowed] of Object.entries(base)) {
      const count = now[file] ?? 0;
      if (count < allowed) drawdowns.push({ rule, file, baseline: allowed, actual: count });
    }
  }
  return { regressions, drawdowns };
}

const total = (counts) => Object.values(counts).reduce((sum, n) => sum + n, 0);

/**
 * server/ and client/src do not import each other, so each half is linted in
 * its own process with a type program of only that half plus shared/. One
 * program over the whole of tsconfig.json peaked above 8 GB; each half needs
 * less, and the first half's memory is released before the second starts.
 */
const HALVES = {
  server: { prefix: "server/", patterns: ["server/**/*.ts"], include: ["server/**/*", "shared/**/*"] },
  client: { prefix: "client/src/", patterns: ["client/src/**/*.{ts,tsx}"], include: ["client/src/**/*", "shared/**/*"] },
};

function halfTsconfig(name) {
  const dir = path.join(projectRoot, "node_modules/.cache/promise-lint");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `tsconfig.${name}.json`);
  const config = {
    extends: path.join(projectRoot, "tsconfig.json"),
    include: HALVES[name].include.map((glob) => path.join(projectRoot, glob)),
    compilerOptions: { incremental: false },
  };
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
  return file;
}

/** Child-process entry: lints one half and writes compact results as JSON. */
async function lintHalf(name, targets, outFile) {
  const ESLint = await loadESLint({ useFlatConfig: true });
  const eslint = new ESLint({
    cwd: projectRoot,
    overrideConfigFile: true,
    overrideConfig: promiseLintConfig(projectRoot, [halfTsconfig(name)]),
  });
  const results = await eslint.lintFiles(targets.length > 0 ? targets : HALVES[name].patterns);
  const compact = results.map(({ filePath, messages }) => ({
    filePath,
    messages: messages.map(({ ruleId, line, column, message, fatal }) => ({ ruleId, line, column, message, fatal })),
  }));
  fs.writeFileSync(outFile, JSON.stringify(compact));
}

/** Lints `files` (or, when null, everything) half by half, each half in a child process. */
function lint(files) {
  const results = [];
  for (const [name, half] of Object.entries(HALVES)) {
    const targets = files ? files.filter((file) => file.startsWith(half.prefix)) : [];
    if (files && targets.length === 0) continue;
    const outFile = path.join(os.tmpdir(), `promise-lint-${process.pid}-${name}.json`);
    const child = spawnSync(
      process.execPath,
      [...process.execArgv, fileURLToPath(import.meta.url), "--half", name, outFile, ...targets],
      { cwd: projectRoot, stdio: "inherit" }
    );
    if (child.status !== 0) throw new Error(`Linting ${name} failed (exit ${child.status}, signal ${child.signal}).`);
    results.push(...JSON.parse(fs.readFileSync(outFile, "utf8")));
    fs.rmSync(outFile, { force: true });
  }
  return results;
}

const LINTED_FILE = /^(server\/.*\.ts|client\/src\/.*\.tsx?)$/;
const EXCLUDED_FILE = /(\.test\.tsx?|\.d\.ts)$|^server\/vite\.ts$/;

/** Lintable files changed against `base` (committed, staged, unstaged or untracked) that still exist. */
export function changedFiles(base, root = projectRoot) {
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  const files = new Set([
    ...git("diff", "--name-only", `${base}...HEAD`),
    ...git("diff", "--name-only", "HEAD"),
    ...git("ls-files", "--others", "--exclude-standard"),
  ]);
  return [...files].filter((f) => LINTED_FILE.test(f) && !EXCLUDED_FILE.test(f) && fs.existsSync(path.join(root, f))).sort();
}

/** Keeps only the baseline entries of `files`, so a partial run compares like with like. */
function restrictBaseline(baseline, files) {
  const keep = new Set(files);
  return Object.fromEntries(
    PROMISE_RULES.map((rule) => [rule, Object.fromEntries(Object.entries(baseline?.[rule] ?? {}).filter(([f]) => keep.has(f)))])
  );
}

async function main() {
  const started = Date.now();
  const halfIndex = process.argv.indexOf("--half");
  if (halfIndex > 0) {
    const [name, outFile, ...targets] = process.argv.slice(halfIndex + 1);
    return lintHalf(name, targets, outFile);
  }
  const filesIndex = process.argv.indexOf("--files");
  if (filesIndex > 0) {
    for (const result of lint(process.argv.slice(filesIndex + 1))) {
      const file = path.relative(projectRoot, result.filePath);
      for (const m of result.messages) console.log(`${file}:${m.line}:${m.column} ${m.ruleId ?? "fatal"} ${m.message}`);
    }
    return;
  }

  const changedIndex = process.argv.indexOf("--changed");
  const changed = changedIndex > 0 ? changedFiles(process.argv[changedIndex + 1] ?? "origin/main") : null;
  if (changed && changed.length === 0) {
    console.log("No changed server/ or client/src files to lint.");
    return;
  }
  const results = lint(changed);
  const actual = countFindings(results);
  const section = readRatchet(SECTION);
  const baseline = changed ? restrictBaseline(section.baseline, changed) : section.baseline;
  const { regressions, drawdowns } = compare(baseline, actual);

  if (process.env.UPDATE_PROMISE_LINT_BASELINE === "1") {
    if (changed) {
      console.error("UPDATE_PROMISE_LINT_BASELINE needs a full run; drop --changed.");
      process.exit(1);
    }
    if (regressions.length > 0) {
      console.error(`Refusing to update: ${regressions.length} regression(s). Run without UPDATE_PROMISE_LINT_BASELINE to see them.`);
      process.exit(1);
    }
    writeRatchet(SECTION, { ...section, baseline: actual });
    console.log(`Recorded ${drawdowns.length} drawdown(s).`);
    return;
  }

  for (const rule of PROMISE_RULES) {
    console.log(`${rule}: ${total(actual[rule])} in ${Object.keys(actual[rule]).length} file(s) (baseline ${total(baseline?.[rule] ?? {})})`);
  }
  if (regressions.length > 0) {
    const regressed = new Set(regressions.map((r) => `${r.rule}\u0000${r.file}`));
    for (const result of results) {
      const file = path.relative(projectRoot, result.filePath).split(path.sep).join("/");
      for (const message of result.messages) {
        if (regressed.has(`${message.ruleId}\u0000${file}`)) {
          console.error(`${file}:${message.line}:${message.column} ${message.ruleId} ${message.message}`);
        }
      }
    }
    for (const r of regressions) console.error(`FAIL ${r.rule}: ${r.file} has ${r.actual}; baseline allows ${r.baseline}`);
    console.error(
      `\nAwait the promise, return it, handle it with .catch(), or mark a deliberate fire-and-forget with \`void\`. ` +
        `For an async event handler, wrap it so its rejection is handled.`
    );
  }
  if (drawdowns.length > 0) {
    console.log(`${drawdowns.length} file/rule pair(s) are below their baseline. Lower it with UPDATE_PROMISE_LINT_BASELINE=1 npm run lint:promises.`);
  }
  console.log(`Linted ${results.length} files in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
  if (regressions.length > 0) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
