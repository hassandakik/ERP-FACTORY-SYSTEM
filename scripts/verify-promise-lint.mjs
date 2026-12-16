#!/usr/bin/env node
/**
 * verify-promise-lint.mjs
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
 * project service, separately from the main lint. Like the main lint it allows
 * no findings at all: the per-file baseline that once tolerated existing
 * violations reached zero and was removed. Inline eslint-disable comments stay
 * forbidden (noInlineConfig). A deliberate fire-and-forget is marked `void`;
 * an async callback for a void slot goes through voidAsync (shared/voidAsync.ts).
 *
 * Usage:
 *   npm run lint:promises
 *   node scripts/verify-promise-lint.mjs --changed [base]
 *     the fast loop: lints only the files changed against base (default
 *     origin/main, plus uncommitted and untracked files). The type program is
 *     still built once (~30 s).
 *   node scripts/verify-promise-lint.mjs --files server/foo.ts client/src/bar.tsx
 *     lints only those files.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { loadESLint } from "eslint";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tseslint from "typescript-eslint";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

async function main() {
  const started = Date.now();
  const halfIndex = process.argv.indexOf("--half");
  if (halfIndex > 0) {
    const [name, outFile, ...targets] = process.argv.slice(halfIndex + 1);
    return lintHalf(name, targets, outFile);
  }
  const filesIndex = process.argv.indexOf("--files");
  const changedIndex = process.argv.indexOf("--changed");
  const files =
    filesIndex > 0
      ? process.argv.slice(filesIndex + 1)
      : changedIndex > 0
        ? changedFiles(process.argv[changedIndex + 1] ?? "origin/main")
        : null;
  if (files && files.length === 0) {
    console.log("No server/ or client/src files to lint.");
    return;
  }
  const results = lint(files);
  const counts = countFindings(results);
  for (const result of results) {
    const file = path.relative(projectRoot, result.filePath).split(path.sep).join("/");
    for (const m of result.messages) console.error(`${file}:${m.line}:${m.column} ${m.ruleId ?? "fatal"} ${m.message}`);
  }
  for (const rule of PROMISE_RULES) {
    console.log(`${rule}: ${total(counts[rule])} in ${Object.keys(counts[rule]).length} file(s)`);
  }
  const findings = PROMISE_RULES.reduce((sum, rule) => sum + total(counts[rule]), 0);
  if (findings > 0) {
    console.error(
      `\nFAIL: ${findings} unhandled promise finding(s). Await the promise, return it, handle it with .catch(), ` +
        `or mark a deliberate fire-and-forget with \`void\`. Pass an async callback to a void slot through voidAsync.`
    );
    process.exitCode = 1;
  }
  console.log(`Linted ${results.length} files in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
