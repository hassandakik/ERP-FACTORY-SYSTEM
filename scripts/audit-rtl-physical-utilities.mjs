#!/usr/bin/env node
/**
 * Ratchet on physical (left/right) Tailwind utilities in client source
 * (system audit 2026-12-09 item 3.3). Logical utilities (ms-/me-, ps-/pe-,
 * start-/end-, text-start/end, border-s/e, rounded-s/e) follow the document
 * direction; physical ones stay on the left in Arabic.
 *
 *   node scripts/audit-rtl-physical-utilities.mjs            # fail if any module grew
 *   node scripts/audit-rtl-physical-utilities.mjs --update   # lower the baseline to today's counts
 *   node scripts/audit-rtl-physical-utilities.mjs --json     # print the counts
 *
 * Baseline: config/ratchets.json "rtl-physical-utilities"; it may only fall.
 * Convert with scripts/codemods/rtl-logical-utilities.mjs. What remains is
 * deliberate (rtl:/ltr: tuned strings, left-1/2 -translate-x-1/2 centring).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { countPhysicalUtilities } from "./codemods/lib/rtlSourceScan.mjs";
import { moduleOf } from "./audit-i18n-raw-literals.mjs";
import { listSourceFiles } from "./codemods/rtl-logical-utilities.mjs";
import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLIENT = path.join(ROOT, "client/src");
const SECTION = "rtl-physical-utilities";

export function countPhysical() {
  const modules = {};
  let total = 0;
  for (const file of listSourceFiles(CLIENT)) {
    const count = countPhysicalUtilities(fs.readFileSync(file, "utf8"), file);
    if (!count) continue;
    const module = moduleOf(path.relative(CLIENT, file).split(path.sep).join("/"));
    modules[module] = (modules[module] ?? 0) + count;
    total += count;
  }
  return { total, modules: Object.fromEntries(Object.entries(modules).sort(([a], [b]) => a.localeCompare(b))) };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const current = countPhysical();
  if (args.has("--json")) {
    console.log(JSON.stringify(current, null, 2));
    return;
  }
  const baseline = readRatchet(SECTION);
  const grew = Object.entries(current.modules)
    .filter(([module, count]) => count > (baseline.modules[module] ?? 0))
    .map(([module, count]) => `${module}: ${count} > ${baseline.modules[module] ?? 0}`);
  if (grew.length) {
    console.error(
      `Physical left/right Tailwind utilities grew; use ms-/me-, ps-/pe-, start-/end-, text-start/end, ` +
        `border-s/e, rounded-s/e (scripts/codemods/rtl-logical-utilities.mjs converts them):\n  ${grew.join("\n  ")}`
    );
    process.exit(1);
  }
  if (args.has("--update")) {
    writeRatchet(SECTION, { ...baseline, total: current.total, modules: current.modules });
    console.log(`rtl physical utilities: baseline lowered to ${current.total} (was ${baseline.total}).`);
    return;
  }
  console.log(`rtl physical utilities: ${current.total} (baseline ${baseline.total}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
