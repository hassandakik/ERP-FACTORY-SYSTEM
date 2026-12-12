#!/usr/bin/env node
/**
 * audit-balance-recompute.mjs
 *
 * Audit 3.8: balances come from the balance engine
 * (server/services/accounting/balances/, ledgerBalanceEngine.ts) and stock
 * values from the stock engine (server/services/inventory/stock-valuation/stockValuation*.ts).
 * This ratchet counts, per server file, the SQL aggregates that recompute them
 * anywhere else:
 *
 *   SUM(... debit_amount / credit_amount ...)   a ledger balance
 *   SUM(... total_value ...)                    a stock value
 *
 * A file may not gain one, and a file not in the baseline may have none, so a
 * new report that sums the ledger or stock itself fails. The baseline is the
 * balance-recompute-ratchet section of config/ratchets.json and may only fall:
 * after moving a report onto the engines, run with --update to lower it (it
 * refuses to raise any count).
 *
 * Not counted: the engines themselves and the accounting integrity
 * diagnostics, which recompute independently on purpose to cross-check the
 * engine. Totals computed in JavaScript over raw entry rows are not detected;
 * the pattern is a lead for review, not proof.
 *
 * Usage:
 *   node scripts/audit-balance-recompute.mjs            # check
 *   node scripts/audit-balance-recompute.mjs --update   # lower the baseline to the current counts
 *   node scripts/audit-balance-recompute.mjs --list     # print current counts
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { readRatchet, writeRatchet } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTION = "balance-recompute-ratchet";
const SERVER_ROOT = "server";

/** The engines, and diagnostics that must recompute independently. */
export const ENGINE_PATHS = [
  "server/services/accounting/balances/",
  "server/services/inventory/stock-valuation/stockValuation",
  "server/services/accounting/integrity/",
];

const LEDGER_SUM = /\bSUM\s*\([^;]{0,120}?\b(?:base_)?(?:debit|credit)_amount/gi;
const STOCK_SUM = /\bSUM\s*\([^;]{0,120}?\btotal_value\b/gi;

/** { ledger, stock } SQL aggregates in one source text. */
export function countBalanceRecompute(source) {
  // JavaScript comments that merely mention SUM(...) are not aggregates.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  return {
    ledger: code.match(LEDGER_SUM)?.length ?? 0,
    stock: code.match(STOCK_SUM)?.length ?? 0,
  };
}

function listSourceFiles(directory) {
  const files = [];
  for (const entry of fs.readdirSync(path.join(projectRoot, directory), { withFileTypes: true })) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...listSourceFiles(relative));
    else if (/\.(ts|mts|mjs)$/.test(entry.name) && !/\.test\.(ts|mjs)$/.test(entry.name)) files.push(relative);
  }
  return files;
}

export function isEngineFile(file) {
  return ENGINE_PATHS.some((prefix) => file.startsWith(prefix));
}

/** { file: count } for every server file outside the engines that sums the ledger or stock itself. */
export function measureBalanceRecompute() {
  const counts = {};
  for (const file of listSourceFiles(SERVER_ROOT).sort()) {
    if (isEngineFile(file)) continue;
    const { ledger, stock } = countBalanceRecompute(fs.readFileSync(path.join(projectRoot, file), "utf8"));
    if (ledger + stock > 0) counts[file] = ledger + stock;
  }
  return counts;
}

/** Files whose count rose above the baseline (a file missing from the baseline has a baseline of 0). */
export function compareBalanceRecompute(current, baseline) {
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
  const current = measureBalanceRecompute();
  if (process.argv.includes("--list")) {
    for (const [file, count] of Object.entries(current).sort(([, a], [, b]) => b - a)) console.log(`${count}\t${file}`);
  }
  const section = readRatchet(SECTION);
  const regressions = compareBalanceRecompute(current, section.files);
  if (regressions.length > 0) {
    console.error(
      "Ledger or stock sums outside the engines increased. Read balances from " +
        "services/accounting/balances (ledgerBalanceEngine) and stock from services/inventory/stockValuation:"
    );
    for (const { file, count, allowed } of regressions) console.error(`- ${file}: ${count} (allowed ${allowed})`);
    process.exitCode = 1;
    return;
  }
  if (process.argv.includes("--update")) {
    writeRatchet(SECTION, { ...section, total: total(current), fileCount: Object.keys(current).length, files: current });
    console.log(`Lowered the balance-recompute baseline to ${total(current)} sums in ${Object.keys(current).length} files.`);
    return;
  }
  console.log(
    `Balance recompute: ${total(current)} sums in ${Object.keys(current).length} files (baseline ${section.total}).`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
