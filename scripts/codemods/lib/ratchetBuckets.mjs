/**
 * Ratchets that bucket counts by folder rather than by file, for the
 * feature-folder move codemod (audit item 4.3). A pure move carries a file's
 * count from its old bucket to its new one, so the baseline total is unchanged
 * and no bucket gains anything its files did not bring.
 *
 * i18n-raw-literals (scripts/audit-i18n-raw-literals.mjs) buckets client
 * literals by `pages/<folder>`, `components/<folder>` or top-level folder, so a
 * page that moves from pages/ into pages/<feature>/ takes its literals along.
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./moduleGraph.mjs";
import { scanLiterals } from "./i18nLiteralScan.mjs";
import { moduleOf } from "../../audit-i18n-raw-literals.mjs";
import { readRatchet, writeRatchet } from "../../lib/ratchets.mjs";

const CLIENT = "client/src/";

function countedByI18nRatchet(file) {
  if (!file.startsWith(CLIENT) || !/\.(tsx|ts)$/.test(file)) return false;
  if (/\.(test|spec|stories)\.tsx?$|\.d\.ts$/.test(file)) return false;
  return !file.split("/").some((part) => part === "i18n" || part === "__tests__" || part === "node_modules");
}

/** Count per moved file, read before the move. Returns [{ from, to, count }]. */
export function measureI18nTransfers(moves) {
  const transfers = [];
  for (const [from, to] of Object.entries(moves)) {
    if (!countedByI18nRatchet(from) && !countedByI18nRatchet(to)) continue;
    const before = moduleOf(from.slice(CLIENT.length));
    const after = moduleOf(to.slice(CLIENT.length));
    if (before === after) continue;
    const count = scanLiterals(fs.readFileSync(path.join(ROOT, from), "utf8"), path.join(ROOT, from)).length;
    if (count) transfers.push({ from: before, to: after, count });
  }
  return transfers;
}

/** Moves the measured counts between buckets of the i18n-raw-literals baseline. */
export function applyI18nTransfers(transfers) {
  if (!transfers.length) return 0;
  const baseline = readRatchet("i18n-raw-literals");
  const modules = { ...baseline.modules };
  let moved = 0;
  for (const { from, to, count } of transfers) {
    modules[from] = (modules[from] ?? 0) - count;
    if (modules[from] < 0) throw new Error(`i18n-raw-literals bucket ${from} would go below zero`);
    if (modules[from] === 0) delete modules[from];
    modules[to] = (modules[to] ?? 0) + count;
    moved += count;
  }
  const sorted = Object.fromEntries(Object.entries(modules).sort(([a], [b]) => a.localeCompare(b)));
  writeRatchet("i18n-raw-literals", { ...baseline, modules: sorted });
  return moved;
}
