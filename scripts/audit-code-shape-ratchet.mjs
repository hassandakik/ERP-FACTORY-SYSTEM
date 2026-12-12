#!/usr/bin/env node
/**
 * audit-code-shape-ratchet.mjs
 *
 * One-way ratchet on code shape, so new code cannot repeat the "slicing" the
 * 2026-12-09 system audit found (god files cut into long step functions, hooks
 * returning 100-key bags, components taking 50+ props). It measures, per
 * application file (client/src, server, shared; tests and .d.ts excluded):
 *
 *   long-functions     functions longer than thresholds.functionLines lines
 *   complex-functions  functions with own cyclomatic complexity above thresholds.cyclomatic
 *   jsx-props          JSX elements with more than thresholds.jsxProps attributes
 *   hook-return-bags   use*() hooks returning an object literal with more than
 *                      thresholds.hookReturnKeys properties
 *
 * scripts/lib/code-shape-metrics.mjs defines each measurement.
 *
 * The code-shape-ratchet section of config/ratchets.json holds the thresholds
 * and, per metric and file, { count, max }: how many items are above the
 * threshold and how large the largest is. The gate fails when
 *   - a file not in the baseline has any item above a threshold (new code
 *     meets the thresholds outright), or
 *   - a baselined file's count or max rises.
 * Thresholds themselves may not be raised above THRESHOLD_CEILINGS below.
 * A renamed or moved file is a new file to this gate: move its baseline entry
 * by hand in the same change and say so in the review.
 *
 * Usage:
 *   npm run audit:code-shape
 *   node scripts/audit-code-shape-ratchet.mjs --json
 *   node scripts/audit-code-shape-ratchet.mjs --file client/src/pages/X.tsx   (items in one file)
 *   UPDATE_CODE_SHAPE_BASELINE=1 node scripts/audit-code-shape-ratchet.mjs
 *     records a drawdown (lowered counts/maxima, files that reached zero). It
 *     refuses while any regression exists, so it cannot make a regression pass.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { DEFAULT_THRESHOLDS, SHAPE_METRICS, measureShapeSource, summarize } from "./lib/code-shape-metrics.mjs";
import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTION = "code-shape-ratchet";
const ROOTS = ["client/src", "server", "shared"];
const SKIP_DIRS = new Set(["node_modules", "dist", "build", "coverage", ".git", "artifacts"]);
const SOURCE = /\.(ts|tsx)$/;
const EXCLUDED = /(\.d\.ts|\.(test|spec)\.tsx?)$/;

/** The loosest thresholds the section may hold. Lowering one is allowed; raising one past these fails. */
export const THRESHOLD_CEILINGS = DEFAULT_THRESHOLDS;

function walk(root, relativeDir, out = []) {
  const absolute = path.join(root, relativeDir);
  if (!fs.existsSync(absolute)) return out;
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const relative = path.posix.join(relativeDir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(root, relative, out);
    } else if (SOURCE.test(entry.name) && !EXCLUDED.test(entry.name)) out.push(relative);
  }
  return out;
}

export function listFiles(root = projectRoot) {
  return ROOTS.flatMap((dir) => walk(root, dir)).sort();
}

/** { metric: { file: [items] } } for every file with at least one item above a threshold. */
export function measureItems(root = projectRoot, thresholds = DEFAULT_THRESHOLDS, files = listFiles(root)) {
  const result = Object.fromEntries(SHAPE_METRICS.map((metric) => [metric, {}]));
  for (const file of files) {
    const found = measureShapeSource(file, fs.readFileSync(path.join(root, file), "utf8"), thresholds);
    for (const metric of SHAPE_METRICS) if (found[metric].length > 0) result[metric][file] = found[metric];
  }
  return result;
}

/** The per-file baseline shape: { metric: { file: { count, max } } }. */
export function summarizeItems(items) {
  return Object.fromEntries(
    SHAPE_METRICS.map((metric) => [
      metric,
      Object.fromEntries(Object.entries(items[metric]).map(([file, list]) => [file, summarize(list)])),
    ])
  );
}

export function measure(root = projectRoot, thresholds = DEFAULT_THRESHOLDS) {
  return summarizeItems(measureItems(root, thresholds));
}

export function thresholdViolations(thresholds) {
  return Object.entries(THRESHOLD_CEILINGS)
    .filter(([key, ceiling]) => !(Number.isInteger(thresholds?.[key]) && thresholds[key] <= ceiling))
    .map(([key, ceiling]) => `thresholds.${key} is ${thresholds?.[key]}; it must be an integer no higher than ${ceiling}`);
}

export function compare(baseline, actual) {
  const regressions = [];
  const drawdowns = [];
  for (const metric of SHAPE_METRICS) {
    const base = baseline?.[metric] ?? {};
    const now = actual[metric] ?? {};
    for (const [file, entry] of Object.entries(now)) {
      const allowed = base[file] ?? { count: 0, max: 0 };
      if (entry.count > allowed.count || entry.max > allowed.max) regressions.push({ metric, file, baseline: allowed, actual: entry });
    }
    for (const [file, allowed] of Object.entries(base)) {
      const entry = now[file] ?? { count: 0, max: 0 };
      if (entry.count < allowed.count || entry.max < allowed.max) drawdowns.push({ metric, file, baseline: allowed, actual: entry });
    }
  }
  return { regressions, drawdowns };
}

const describeEntry = ({ count, max }) => (count === 0 ? "none" : `${count} item(s), largest ${max}`);
const totalCount = (entries) => Object.values(entries).reduce((sum, entry) => sum + entry.count, 0);

function printFile(file, thresholds) {
  const found = measureShapeSource(file, fs.readFileSync(path.join(projectRoot, file), "utf8"), thresholds);
  for (const metric of SHAPE_METRICS) {
    for (const item of found[metric]) console.log(`${file}:${item.line} ${metric} ${item.name} (${item.size})`);
  }
}

function main() {
  const started = Date.now();
  const section = readRatchet(SECTION);
  const thresholds = section.thresholds;
  const invalid = thresholdViolations(thresholds);
  if (invalid.length > 0) {
    for (const message of invalid) console.error(`FAIL ${message}`);
    process.exit(1);
  }
  const fileIndex = process.argv.indexOf("--file");
  if (fileIndex > 0) return printFile(process.argv[fileIndex + 1], thresholds);

  const items = measureItems(projectRoot, thresholds);
  const actual = summarizeItems(items);
  const { regressions, drawdowns } = compare(section.baseline, actual);

  if (process.env.UPDATE_CODE_SHAPE_BASELINE === "1") {
    if (regressions.length > 0) {
      console.error(`Refusing to update: ${regressions.length} regression(s). Fix them first (run without UPDATE_CODE_SHAPE_BASELINE).`);
      process.exit(1);
    }
    writeRatchet(SECTION, { ...section, baseline: actual });
    console.log(`Recorded ${drawdowns.length} drawdown(s).`);
    return;
  }

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ thresholds, totals: Object.fromEntries(SHAPE_METRICS.map((m) => [m, totalCount(actual[m])])), regressions, drawdowns }, null, 2));
  } else {
    for (const metric of SHAPE_METRICS) {
      console.log(`${metric}: ${totalCount(actual[metric])} item(s) in ${Object.keys(actual[metric]).length} file(s) (baseline ${totalCount(section.baseline?.[metric] ?? {})})`);
    }
    for (const r of regressions) {
      console.error(`FAIL ${r.metric}: ${r.file} has ${describeEntry(r.actual)}; baseline allows ${describeEntry(r.baseline)}`);
      for (const item of items[r.metric][r.file] ?? []) console.error(`       ${r.file}:${item.line} ${item.name} (${item.size})`);
    }
    if (regressions.length > 0) {
      console.error(
        `\nThresholds: functions <= ${thresholds.functionLines} lines and cyclomatic complexity <= ${thresholds.cyclomatic}; ` +
          `JSX elements <= ${thresholds.jsxProps} props; hooks return <= ${thresholds.hookReturnKeys} keys. ` +
          `Split by responsibility (narrow props, state co-located with its dialog, named domain functions), not by size.`
      );
    }
    if (drawdowns.length > 0) {
      console.log(`${drawdowns.length} file/metric pair(s) are below their baseline. Record it with UPDATE_CODE_SHAPE_BASELINE=1 npm run audit:code-shape.`);
    }
    console.log(`Scanned in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
  }
  if (regressions.length > 0) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
