#!/usr/bin/env node
/**
 * audit-local-formatters.mjs
 *
 * Numbers, amounts and dates are turned into display text by one module,
 * client/src/lib/format, which follows the user's language and date-format
 * setting. This ratchet counts the formatting calls made anywhere else in the
 * client, per file:
 *
 *   new Intl.NumberFormat(   new Intl.DateTimeFormat(
 *   .toLocaleString(         .toLocaleDateString(        .toLocaleTimeString(
 *   format(...) imported from "date-fns"
 *
 * A file may not gain a call, and a file not in the baseline may have none, so a
 * new local formatter fails. The baseline is the local-formatter-ratchet section
 * of config/ratchets.json and may only fall: after moving calls to the module,
 * run with --update to lower it (it refuses to raise any count).
 *
 * Usage:
 *   node scripts/audit-local-formatters.mjs            # check
 *   node scripts/audit-local-formatters.mjs --update   # lower the baseline to the current counts
 *   node scripts/audit-local-formatters.mjs --list     # print current counts
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTION = "local-formatter-ratchet";
const CLIENT_ROOT = "client/src";
const FORMAT_MODULE = "client/src/lib/format/";

const DIRECT_PATTERNS = [
  /\bnew\s+Intl\.NumberFormat\s*\(/g,
  /\bnew\s+Intl\.DateTimeFormat\s*\(/g,
  /\.toLocaleString\s*\(/g,
  /\.toLocaleDateString\s*\(/g,
  /\.toLocaleTimeString\s*\(/g,
];
const DATE_FNS_IMPORT = /import\s*\{([^}]*)\}\s*from\s*["']date-fns["']/g;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Number of local formatting calls in one source text. */
export function countLocalFormatters(source) {
  let count = 0;
  for (const pattern of DIRECT_PATTERNS) count += source.match(pattern)?.length ?? 0;
  for (const match of source.matchAll(DATE_FNS_IMPORT)) {
    for (const specifier of match[1].split(",")) {
      const [imported, local] = specifier.trim().split(/\s+as\s+/);
      if (imported?.trim() !== "format") continue;
      const name = (local ?? imported).trim();
      const calls = source.match(new RegExp(`(?<![\\w.$])${escapeRegExp(name)}\\s*\\(`, "g"))?.length ?? 0;
      count += calls;
    }
  }
  return count;
}

function listSourceFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(path.join(projectRoot, directory), { withFileTypes: true })) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...listSourceFiles(relative));
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) files.push(relative);
  }
  return files;
}

/** { file: count } for every client file outside the format module with at least one local formatting call. */
export function measureLocalFormatters() {
  const counts = {};
  for (const file of listSourceFiles(CLIENT_ROOT).sort()) {
    if (file.startsWith(FORMAT_MODULE)) continue;
    const count = countLocalFormatters(fs.readFileSync(path.join(projectRoot, file), "utf8"));
    if (count > 0) counts[file] = count;
  }
  return counts;
}

/** Files whose count rose above the baseline (a file missing from the baseline has a baseline of 0). */
export function compareLocalFormatters(current, baseline) {
  const regressions = [];
  for (const [file, count] of Object.entries(current)) {
    const allowed = baseline[file] ?? 0;
    if (count > allowed) regressions.push({ file, count, allowed });
  }
  return regressions;
}

function total(counts) {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

function main() {
  const current = measureLocalFormatters();
  if (process.argv.includes("--list")) {
    for (const [file, count] of Object.entries(current).sort(([, a], [, b]) => b - a)) console.log(`${count}\t${file}`);
  }
  const section = readRatchet(SECTION);
  const regressions = compareLocalFormatters(current, section.files);
  if (regressions.length > 0) {
    console.error("Local number/date formatters increased. Use client/src/lib/format (useFormatters, formatNumber, formatMoney, formatDate ...) instead:");
    for (const { file, count, allowed } of regressions) console.error(`- ${file}: ${count} (allowed ${allowed})`);
    process.exitCode = 1;
    return;
  }
  if (process.argv.includes("--update")) {
    writeRatchet(SECTION, { ...section, total: total(current), files: current });
    console.log(`Lowered the local-formatter baseline to ${total(current)} calls in ${Object.keys(current).length} files.`);
    return;
  }
  console.log(
    `Local formatters: ${total(current)} calls in ${Object.keys(current).length} files (baseline ${section.total}).`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
