#!/usr/bin/env node
/**
 * audit-test-typecheck-ratchet.mjs
 *
 * `npm run check:tests`. Type-checks the tests with tsconfig.tests.json (every
 * file under tests/ and every co-located *.test.ts(x) under client/src, server
 * and shared, which tsconfig.json excludes) and ratchets the errors per file.
 *
 * Vitest strips types without checking them, so the test suite collected
 * about 1,200 type errors before this gate existed. The
 * test-typecheck-ratchet section of config/ratchets.json holds the exact
 * per-file error count on the day the gate landed. The gate fails when a
 * file's count rises above its baseline or a file that is not in the baseline
 * has any error: new and clean test files stay clean. When a count falls it
 * asks for the baseline to be lowered and still passes. It fails closed when
 * tsc exits non-zero without reporting a type error (a crash or an
 * out-of-memory kill is not a pass).
 *
 * Usage:
 *   npm run check:tests
 *   node scripts/audit-test-typecheck-ratchet.mjs --tsc-output <file>
 *     reads saved `tsc -p tsconfig.tests.json` output instead of running tsc.
 *   UPDATE_TEST_TYPECHECK_BASELINE=1 npm run check:tests
 *     records a drawdown. It refuses while any regression exists, so it cannot
 *     make a regression pass.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTION = "test-typecheck-ratchet";
const ERROR_LINE = /^(.+?)\(\d+,\d+\): error (TS\d+): /;

/** Per-file error counts from tsc's plain (non-pretty) output. Paths are repository-relative with forward slashes. */
export function parseTscOutput(text) {
  const counts = {};
  for (const line of text.split(/\r?\n/)) {
    const match = ERROR_LINE.exec(line);
    if (!match) continue;
    const file = match[1].replace(/\\/g, "/");
    counts[file] = (counts[file] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
}

export function compare(baseline, actual) {
  const regressions = [];
  const drawdowns = [];
  for (const [file, count] of Object.entries(actual)) {
    const allowed = baseline[file] ?? 0;
    if (count > allowed) regressions.push({ file, baseline: allowed, actual: count });
  }
  for (const [file, allowed] of Object.entries(baseline)) {
    const count = actual[file] ?? 0;
    if (count < allowed) drawdowns.push({ file, baseline: allowed, actual: count });
  }
  return { regressions, drawdowns };
}

function runTsc() {
  // One checker keeps the peak heap near 7 GB; the default (four) needs about 9 GB.
  const result = spawnSync(
    process.execPath,
    ["node_modules/.bin/tsc", "--noEmit", "--pretty", "false", "-p", "tsconfig.tests.json", "--checkers", "1"],
    { cwd: projectRoot, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }
  );
  return { status: result.status, signal: result.signal, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

const total = (counts) => Object.values(counts).reduce((sum, n) => sum + n, 0);

function main() {
  const started = Date.now();
  const outputIndex = process.argv.indexOf("--tsc-output");
  const tsc =
    outputIndex > 0
      ? { status: 1, signal: null, output: fs.readFileSync(process.argv[outputIndex + 1], "utf8") }
      : runTsc();
  const actual = parseTscOutput(tsc.output);
  if (tsc.status !== 0 && total(actual) === 0) {
    console.error(tsc.output.slice(-4000));
    console.error(`tsc -p tsconfig.tests.json failed without reporting a type error (exit ${tsc.status}, signal ${tsc.signal}).`);
    process.exit(1);
  }

  const section = readRatchet(SECTION);
  const baseline = section.baseline ?? {};
  const { regressions, drawdowns } = compare(baseline, actual);

  if (process.env.UPDATE_TEST_TYPECHECK_BASELINE === "1") {
    if (regressions.length > 0) {
      console.error(`Refusing to update: ${regressions.length} file(s) gained type errors. Run without UPDATE_TEST_TYPECHECK_BASELINE to see them.`);
      process.exit(1);
    }
    writeRatchet(SECTION, { ...section, baseline: actual });
    console.log(`Recorded ${drawdowns.length} drawdown(s): ${total(actual)} error(s) in ${Object.keys(actual).length} file(s).`);
    return;
  }

  console.log(
    `Test type errors: ${total(actual)} in ${Object.keys(actual).length} file(s) (baseline ${total(baseline)} in ${Object.keys(baseline).length}).`
  );
  if (regressions.length > 0) {
    const regressed = new Set(regressions.map((r) => r.file));
    for (const line of tsc.output.split(/\r?\n/)) {
      const match = ERROR_LINE.exec(line);
      if (match && regressed.has(match[1].replace(/\\/g, "/"))) console.error(line);
    }
    for (const r of regressions) console.error(`FAIL ${r.file} has ${r.actual} type error(s); baseline allows ${r.baseline}`);
    console.error(`\nTests must type-check: fix the errors above (npx tsc --noEmit -p tsconfig.tests.json).`);
  }
  if (drawdowns.length > 0) {
    console.log(`${drawdowns.length} file(s) are below their baseline. Lower it with UPDATE_TEST_TYPECHECK_BASELINE=1 npm run check:tests.`);
  }
  console.log(`Finished in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
  if (regressions.length > 0) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
