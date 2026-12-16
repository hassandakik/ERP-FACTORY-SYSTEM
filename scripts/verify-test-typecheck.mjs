#!/usr/bin/env node
/**
 * verify-test-typecheck.mjs
 *
 * `npm run check:tests`. Type-checks the tests with tsconfig.tests.json (every
 * file under tests/ and every co-located *.test.ts(x) under client/src, server
 * and shared, which tsconfig.json excludes) and fails on any type error.
 *
 * Vitest strips types without checking them, so the test suite once collected
 * about 1,200 type errors. A per-file ratchet (the former
 * test-typecheck-ratchet section of config/ratchets.json) drew that down to
 * zero; it was then replaced by this plain zero-error rule, with no baseline and
 * no allowance. It fails closed when tsc exits non-zero without reporting a type
 * error (a crash or an out-of-memory kill is not a pass).
 *
 * Usage:
 *   npm run check:tests
 *   node scripts/verify-test-typecheck.mjs --tsc-output <file>
 *     reads saved `tsc -p tsconfig.tests.json` output instead of running tsc.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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

/** The verdict for one tsc run: passes only on a clean exit with no reported error. */
export function evaluate({ status, output }) {
  const counts = parseTscOutput(output);
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  if (total > 0) return { ok: false, reason: "type-errors", counts, total };
  if (status !== 0) return { ok: false, reason: "tsc-failed", counts, total };
  return { ok: true, reason: "clean", counts, total };
}

function runTsc() {
  // Check the entire test project in one thread to limit peak memory.
  const result = spawnSync(
    process.execPath,
    [
      "node_modules/.bin/tsc", "--noEmit", "--pretty", "false", "-p", "tsconfig.tests.json",
      "--singleThreaded", "--checkers", "1",
    ],
    {
      cwd: projectRoot,
      env: { GOMEMLIMIT: "4200MiB", GOMAXPROCS: "2", ...process.env },
      encoding: "utf8",
      maxBuffer: 256 * 1024 * 1024,
    }
  );
  return { status: result.status, signal: result.signal, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

function main() {
  const started = Date.now();
  const outputIndex = process.argv.indexOf("--tsc-output");
  const tsc =
    outputIndex > 0
      ? { status: 0, signal: null, output: fs.readFileSync(process.argv[outputIndex + 1], "utf8") }
      : runTsc();
  const verdict = evaluate(tsc);

  if (verdict.reason === "tsc-failed") {
    console.error(tsc.output.slice(-4000));
    console.error(`tsc -p tsconfig.tests.json failed without reporting a type error (exit ${tsc.status}, signal ${tsc.signal}).`);
    process.exit(1);
  }
  if (verdict.reason === "type-errors") {
    for (const line of tsc.output.split(/\r?\n/)) if (ERROR_LINE.test(line)) console.error(line);
    console.error(
      `\nTests must type-check with zero errors: ${verdict.total} error(s) in ${Object.keys(verdict.counts).length} file(s). ` +
        `There is no allowance; fix the errors above (npx tsc --noEmit -p tsconfig.tests.json).`
    );
    process.exit(1);
  }
  console.log(`Tests type-check cleanly (0 errors) in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
