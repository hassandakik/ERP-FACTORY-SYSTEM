#!/usr/bin/env node
/**
 * Raw-literal ratchet for the keyed-translation migration (system audit
 * 2026-12-09 item 3.1). Counts English interface literals still written in
 * client source (JSX text, placeholder/title/aria-label/alt/label/description
 * props, toast title/description) per module, with the same detector the
 * codemod uses (scripts/codemods/lib/i18nLiteralScan.mjs).
 *
 *   node scripts/audit-i18n-raw-literals.mjs            # fail if any module grew
 *   node scripts/audit-i18n-raw-literals.mjs --update   # lower the baseline to today's counts
 *   node scripts/audit-i18n-raw-literals.mjs --json     # print the counts
 *
 * The baseline lives in config/ratchets.json ("i18n-raw-literals") and may only
 * fall; --update refuses to raise any number. When every module reaches zero
 * the DOM translator (components/ApplicationInterfaceTranslator) can go.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scanLiterals } from "./codemods/lib/i18nLiteralScan.mjs";
import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLIENT = path.join(ROOT, "client/src");
const SECTION = "i18n-raw-literals";

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "i18n" || entry.name === "__tests__" || entry.name === "node_modules") continue;
      walk(full, out);
    } else if (/\.(tsx|ts)$/.test(entry.name) && !/\.(test|spec|stories)\.tsx?$|\.d\.ts$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

export function moduleOf(relative) {
  const parts = relative.split("/");
  if ((parts[0] === "pages" || parts[0] === "components") && parts.length > 2) return `${parts[0]}/${parts[1]}`;
  if (parts[0] === "pages" || parts[0] === "components") return `${parts[0]}/(root)`;
  return parts.length > 1 ? parts[0] : "(root)";
}

export function countRawLiterals() {
  const modules = {};
  let total = 0;
  for (const file of walk(CLIENT)) {
    const relative = path.relative(CLIENT, file).split(path.sep).join("/");
    let count;
    try {
      count = scanLiterals(fs.readFileSync(file, "utf8"), file).length;
    } catch (error) {
      throw new Error(`${relative}: ${error.message}`, { cause: error });
    }
    if (!count) continue;
    const module = moduleOf(relative);
    modules[module] = (modules[module] ?? 0) + count;
    total += count;
  }
  return { total, modules: Object.fromEntries(Object.entries(modules).sort(([a], [b]) => a.localeCompare(b))) };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const current = countRawLiterals();
  if (args.has("--json")) {
    console.log(JSON.stringify(current, null, 2));
    return;
  }
  const baseline = readRatchet(SECTION);
  const grew = [];
  for (const [module, count] of Object.entries(current.modules)) {
    const allowed = baseline.modules[module] ?? 0;
    if (count > allowed) grew.push(`${module}: ${count} > ${allowed}`);
  }
  if (grew.length) {
    console.error(
      `Raw English interface literals grew. Use t()/useModuleTranslation (client/src/i18n/moduleCatalog.ts) ` +
        `or run scripts/codemods/i18n-literals-to-keys.mjs on the module:\n  ${grew.join("\n  ")}`
    );
    process.exit(1);
  }
  const fell = Object.entries(baseline.modules).filter(([module, count]) => (current.modules[module] ?? 0) < count);
  if (args.has("--update")) {
    writeRatchet(SECTION, { ...baseline, total: current.total, modules: current.modules });
    console.log(`i18n raw literals: baseline lowered to ${current.total} (was ${baseline.total}).`);
    return;
  }
  console.log(
    `i18n raw literals: ${current.total} (baseline ${baseline.total}).` +
      (fell.length ? ` ${fell.length} module(s) fell; run with --update to lock the lower counts.` : "")
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
