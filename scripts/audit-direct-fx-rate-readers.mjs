#!/usr/bin/env node
/**
 * audit-direct-fx-rate-readers.mjs (audit item 4.5)
 *
 * Lists every statement in server/ that reads a saved exchange-rate table
 * (exchange_rates, factory_fx_rates) or the fx_rate_quotes view directly,
 * outside the modules that own them:
 *
 *   server/services/fx/exchangeRateService.ts   the one read service
 *   the audited rate writers (they lock and read the rows they replace)
 *
 * tests/direct-fx-rate-readers.test.ts holds the reviewed list of the readers
 * that remain (direct-fx-rate-readers.remaining.json); a reader may disappear
 * from it but not be added. Move a reader onto the service and lower its count.
 *
 *   node scripts/audit-direct-fx-rate-readers.mjs          # summary
 *   node scripts/audit-direct-fx-rate-readers.mjs --json   # per file counts
 *   node scripts/audit-direct-fx-rate-readers.mjs --lines  # file:line list
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const RATE_OWNERS = [
  "server/services/fx/exchangeRateService.ts",
  "server/services/accounting/exchange-rate-writes/exchangeRateWrites.ts",
  "server/services/accounting/exchange-rate-writes/saveCompanyExchangeRate.ts",
  "server/services/accounting/exchange-rate-writes/exchangeRateWritesDocumentDatesForCurrency.ts",
];

const TABLES = [
  { table: "exchange_rates", camel: "exchangeRates" },
  { table: "factory_fx_rates", camel: "factoryFxRates" },
  { table: "fx_rate_quotes", camel: null },
];

const SKIP_DIRS = new Set(["node_modules", "startup-schema", "migrations"]);

function listServerFiles(dir = path.join(projectRoot, "server"), out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) listServerFiles(path.join(dir, entry.name), out);
      continue;
    }
    if (!/\.(ts|mjs)$/.test(entry.name) || /\.test\.|\.d\.ts$/.test(entry.name)) continue;
    out.push(path.join(dir, entry.name));
  }
  return out;
}

function lineOf(source, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (source.charCodeAt(i) === 10) line += 1;
  return line;
}

function patternsFor({ table, camel }) {
  const patterns = [new RegExp(String.raw`\b(?:FROM|JOIN)\s+(?:public\.)?"?${table}"?(?![\w])`, "gi")];
  if (camel) patterns.push(new RegExp(String.raw`\.from\(\s*(?:schema\.)?${camel}\s*\)`, "g"));
  return patterns;
}

/** Every direct read site: { table, file, line }. */
export function findDirectRateReaders() {
  const sites = [];
  for (const absolute of listServerFiles()) {
    const file = path.relative(projectRoot, absolute).split(path.sep).join("/");
    if (RATE_OWNERS.includes(file)) continue;
    const source = fs.readFileSync(absolute, "utf8");
    for (const spec of TABLES) {
      for (const pattern of patternsFor(spec)) {
        for (const match of source.matchAll(pattern)) sites.push({ table: spec.table, file, line: lineOf(source, match.index) });
      }
    }
  }
  return sites.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

/** { [file]: count } */
export function directRateReaderCounts(sites = findDirectRateReaders()) {
  const counts = {};
  for (const site of sites) counts[site.file] = (counts[site.file] ?? 0) + 1;
  return counts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sites = findDirectRateReaders();
  if (process.argv.includes("--json")) console.log(JSON.stringify(directRateReaderCounts(sites), null, 2));
  else if (process.argv.includes("--lines")) for (const s of sites) console.log(`${s.table}\t${s.file}:${s.line}`);
  else console.log(`${sites.length} direct exchange-rate read sites in ${Object.keys(directRateReaderCounts(sites)).length} files`);
}
