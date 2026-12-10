#!/usr/bin/env node
/**
 * audit-layering-debt-ratchet.mjs
 *
 * One-way ratchet for layering debt that is too large to remove in one
 * change. It counts, per file:
 *
 *   raw-fetch      `fetch(` calls in client/src/pages and client/src/components
 *                  (tests excluded). Fix: call the API through apiRequest /
 *                  queryClient (@/lib/queryClient) or a typed client in @/lib.
 *   route-db       Route files under server/routes (tests excluded) that import
 *                  server/db directly (1 per file). Fix: move the query into a
 *                  service under server/services and call that.
 *   vi-mock        `vi.mock(` / `vi.doMock(` calls in test files (tests/,
 *                  server/, shared/, client/src). Fix: test through the real
 *                  module, a database fixture, or an injected dependency.
 *   route-step-chain
 *                  Route files under server/routes (tests excluded) that use
 *                  the step-chaining sentinel: a step returns
 *                  `{ done: true, value: res.status(..).json(..) }` and the
 *                  handler does `if (step.done) return step.value` (1 per file).
 *                  Fix: one service function with typed input and output that
 *                  throws a typed error (e.g. HttpError); the handler answers.
 *   route-business-logic
 *                  Route files under server/routes (tests excluded) that write
 *                  to the database themselves: `db.`/`tx.` transaction, insert,
 *                  update or delete (1 per file). Fix: move the rules and
 *                  writes into a service under server/services.
 *
 * The layering-debt-ratchet section of config/ratchets.json holds the exact
 * per-file baseline. The gate fails when a file's count rises above its
 * baseline or a file that is not in the baseline gains a hit. When a count
 * falls it asks for the baseline to be lowered and still passes.
 *
 * Usage:
 *   npm run audit:layering-debt
 *   node scripts/audit-layering-debt-ratchet.mjs --json
 *   UPDATE_LAYERING_DEBT_BASELINE=1 node scripts/audit-layering-debt-ratchet.mjs
 *     rewrites the baseline from the current tree. Use it to record a drawdown,
 *     never to make a regression pass.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTION = "layering-debt-ratchet";
const SKIP_DIRS = new Set(["node_modules", "dist", "build", "coverage", ".git", "artifacts"]);
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const SOURCE_EXT = /\.[cm]?[jt]sx?$/;

function walk(root, relativeDir, out = []) {
  const absolute = path.join(root, relativeDir);
  if (!fs.existsSync(absolute)) return out;
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const relative = path.posix.join(relativeDir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(root, relative, out);
    } else if (SOURCE_EXT.test(entry.name)) out.push(relative);
  }
  return out;
}

/** Drops // and /* *\/ comments so commented-out code is not counted. Strings are kept. */
function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

function countMatches(text, pattern) {
  return (stripComments(text).match(pattern) ?? []).length;
}

const IMPORT_FROM = /(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/g;

function importsServerDb(root, file, text) {
  const target = path.join(root, "server/db");
  for (const match of stripComments(text).matchAll(IMPORT_FROM)) {
    const spec = match[1];
    if (!spec.startsWith(".")) continue;
    const resolved = path.join(root, path.dirname(file), spec);
    if (resolved === target || resolved === target + ".ts" || resolved === path.join(target, "index")) return true;
  }
  return false;
}

/** `{ done: true as const, value }` / `if (x.done) return x.value`. */
const STEP_SENTINEL = /\bdone\s*:\s*(?:true|false)\b|\.done\s*\)\s*return\b/;
/** A transaction, insert, update or delete on the db handle or a transaction (`db`, `tx`, `trx`). */
const DB_WRITE = /\b(?:db|tx|trx)\s*\.\s*(?:transaction|insert|update|delete)\s*\(/;

const routeFiles = (root) => walk(root, "server/routes").filter((f) => !TEST_FILE.test(f));

export const CHECKS = {
  "raw-fetch": {
    title: "Raw fetch() in a client page or component",
    files: (root) =>
      [...walk(root, "client/src/pages"), ...walk(root, "client/src/components")].filter((f) => !TEST_FILE.test(f)),
    count: (_root, _file, text) => countMatches(text, /(?<![\w.$])fetch\s*\(/g),
  },
  "route-db": {
    title: "Route file importing server/db directly",
    files: routeFiles,
    count: (root, file, text) => (importsServerDb(root, file, text) ? 1 : 0),
  },
  "vi-mock": {
    title: "vi.mock() / vi.doMock() in a test",
    files: (root) =>
      ["tests", "server", "shared", "client/src"].flatMap((dir) => walk(root, dir)).filter((f) => TEST_FILE.test(f)),
    count: (_root, _file, text) => countMatches(text, /\bvi\.(?:do)?[mM]ock\s*\(/g),
  },
  "route-step-chain": {
    title: "Route file using the { done, value } step-chaining sentinel",
    files: routeFiles,
    count: (_root, _file, text) => (STEP_SENTINEL.test(stripComments(text)) ? 1 : 0),
  },
  "route-business-logic": {
    title: "Route file writing to the database itself (transaction/insert/update/delete)",
    files: routeFiles,
    count: (_root, _file, text) => (DB_WRITE.test(stripComments(text)) ? 1 : 0),
  },
};

/**
 * @param {string} [root]
 * @returns {Record<string, Record<string, number>>} per check id, { file: count }
 */
export function measure(root = projectRoot) {
  const result = {};
  for (const [id, check] of Object.entries(CHECKS)) {
    const counts = {};
    for (const file of check.files(root).sort()) {
      const n = check.count(root, file, fs.readFileSync(path.join(root, file), "utf8"));
      if (n > 0) counts[file] = n;
    }
    result[id] = counts;
  }
  return result;
}

export function compare(baseline, actual) {
  const regressions = [];
  const drawdowns = [];
  for (const id of Object.keys(CHECKS)) {
    const base = baseline[id] ?? {};
    const now = actual[id] ?? {};
    for (const [file, count] of Object.entries(now)) {
      const allowed = base[file] ?? 0;
      if (count > allowed) regressions.push({ check: id, file, baseline: allowed, actual: count });
    }
    for (const [file, allowed] of Object.entries(base)) {
      const count = now[file] ?? 0;
      if (count < allowed) drawdowns.push({ check: id, file, baseline: allowed, actual: count });
    }
  }
  return { regressions, drawdowns };
}

const total = (counts) => Object.values(counts).reduce((sum, n) => sum + n, 0);

function main() {
  const actual = measure();
  const section = readRatchet(SECTION);
  if (process.env.UPDATE_LAYERING_DEBT_BASELINE === "1") {
    writeRatchet(SECTION, { ...section, baseline: actual });
    for (const id of Object.keys(CHECKS)) console.log(`${id}: ${total(actual[id])} in ${Object.keys(actual[id]).length} files`);
    return;
  }
  const { regressions, drawdowns } = compare(section.baseline ?? {}, actual);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ totals: Object.fromEntries(Object.entries(actual).map(([k, v]) => [k, total(v)])), regressions, drawdowns }, null, 2));
  } else {
    for (const id of Object.keys(CHECKS)) {
      console.log(`${id}: ${total(actual[id])} (baseline ${total(section.baseline?.[id] ?? {})})`);
    }
    for (const r of regressions) {
      console.error(`FAIL ${CHECKS[r.check].title}: ${r.file} has ${r.actual}, baseline allows ${r.baseline}`);
    }
    if (drawdowns.length) {
      console.log(
        `${drawdowns.length} file(s) are below their baseline. Lower it with UPDATE_LAYERING_DEBT_BASELINE=1 npm run audit:layering-debt.`
      );
    }
  }
  if (regressions.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
