#!/usr/bin/env node
/**
 * audit-theme-tokens.mjs
 *
 * Colour belongs to the semantic theme tokens (bg-success-soft,
 * text-muted-foreground, border-border ... in
 * client/src/styles/foundation/index-theme-tokens.css), and page look belongs to
 * components, not to per-page skins. This ratchet tracks two one-way numbers:
 *
 *   pageStylesheets    the .css files under client/src outside client/src/styles/
 *                      (page- and component-scoped skins). A stylesheet may be
 *                      deleted, never added.
 *   paletteUtilities   per-file counts of raw Tailwind palette utilities
 *                      (bg-green-500/10, text-slate-600, dark:border-red-800 ...)
 *                      in client .ts/.tsx. A file may not gain one, and a file
 *                      not in the baseline may have none.
 *
 * The baseline is the theme-token-ratchet section of config/ratchets.json and
 * may only fall: after migrating a module (scripts/codemod-semantic-colour-tokens.mjs)
 * or retiring a stylesheet, run with --update to lower it (it refuses to raise).
 *
 * Usage:
 *   node scripts/audit-theme-tokens.mjs            # check
 *   node scripts/audit-theme-tokens.mjs --update   # lower the baseline to the current counts
 *   node scripts/audit-theme-tokens.mjs --list     # print current per-file counts
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTION = "theme-token-ratchet";
const CLIENT_ROOT = "client/src";
const SHARED_STYLES = "client/src/styles/";

const PALETTE_UTILITY =
  /(?<![\w-])(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|outline|divide|from|via|to|fill|stroke|decoration|placeholder|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)(?:\/\d+)?(?![\w-])/g;

/** Number of raw palette utilities in one source text. */
export function countPaletteUtilities(source) {
  return source.match(PALETTE_UTILITY)?.length ?? 0;
}

function listFiles(directory, accept) {
  const files = [];
  for (const entry of fs.readdirSync(path.join(projectRoot, directory), { withFileTypes: true })) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__" && entry.name !== "node_modules") files.push(...listFiles(relative, accept));
    } else if (accept(entry.name)) files.push(relative);
  }
  return files;
}

/** Page- and component-scoped stylesheets: every client .css outside client/src/styles/. */
export function measurePageStylesheets() {
  return listFiles(CLIENT_ROOT, (name) => name.endsWith(".css"))
    .filter((file) => !file.startsWith(SHARED_STYLES) && file !== `${CLIENT_ROOT}/index.css`)
    .sort();
}

/** { file: count } for every client source file with at least one raw palette utility. */
export function measurePaletteUtilities() {
  const counts = {};
  const files = listFiles(CLIENT_ROOT, (name) => /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name));
  for (const file of files.sort()) {
    const count = countPaletteUtilities(fs.readFileSync(path.join(projectRoot, file), "utf8"));
    if (count > 0) counts[file] = count;
  }
  return counts;
}

/** Everything that went up against the baseline. */
export function compareThemeTokens(current, baseline) {
  const failures = [];
  const allowedSheets = new Set(baseline.pageStylesheets);
  for (const file of current.pageStylesheets) {
    if (!allowedSheets.has(file)) failures.push(`new page stylesheet ${file}: put the rules in a component or token`);
  }
  for (const [file, count] of Object.entries(current.paletteUtilities)) {
    const allowed = baseline.paletteUtilities.files[file] ?? 0;
    if (count > allowed) failures.push(`${file}: ${count} raw palette utilities (allowed ${allowed})`);
  }
  return failures;
}

function total(counts) {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

function main() {
  const current = { pageStylesheets: measurePageStylesheets(), paletteUtilities: measurePaletteUtilities() };
  if (process.argv.includes("--list")) {
    for (const [file, count] of Object.entries(current.paletteUtilities).sort(([, a], [, b]) => b - a)) {
      console.log(`${count}\t${file}`);
    }
  }
  const section = readRatchet(SECTION);
  const failures = compareThemeTokens(current, section);
  if (failures.length > 0) {
    console.error("Theme-token ratchet failed. Use the semantic tokens (bg-success-soft, text-muted-foreground ...):");
    for (const failure of failures) console.error(`- ${failure}`);
    process.exitCode = 1;
    return;
  }
  const utilityTotal = total(current.paletteUtilities);
  if (process.argv.includes("--update")) {
    writeRatchet(SECTION, {
      ...section,
      pageStylesheetCount: current.pageStylesheets.length,
      pageStylesheets: current.pageStylesheets,
      paletteUtilities: { total: utilityTotal, files: current.paletteUtilities },
    });
    console.log(
      `Lowered the theme-token baseline to ${current.pageStylesheets.length} page stylesheets and ${utilityTotal} palette utilities.`
    );
    return;
  }
  console.log(
    `Theme tokens: ${current.pageStylesheets.length} page stylesheets (baseline ${section.pageStylesheetCount}), ` +
      `${utilityTotal} raw palette utilities in ${Object.keys(current.paletteUtilities).length} files (baseline ${section.paletteUtilities.total}).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
