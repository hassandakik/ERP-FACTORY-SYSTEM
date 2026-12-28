#!/usr/bin/env node
/**
 * audit-direct-ledger-stock-writers.mjs
 *
 * Lists every statement in server/ that writes one of the four balance tables
 * directly, outside the module that owns that table:
 *
 *   inventory          owned by the ERP inventory service (adjustInventory and
 *                      the named balance operations beside it)
 *   voucher_entries    owned by the posting engine (postBalancedVoucherTx and
 *                      replaceVoucherEntriesTx) and the voucher-entry-writes
 *                      module every other flow writes its lines through
 *   factory_bales      owned by the Factory stock-state service and the named
 *                      writes in factory-stock-writes beside it
 *   factory_raw_stock  owned the same way
 *
 * tests/direct-ledger-stock-writers.test.ts holds the reviewed list of the
 * writers that remain; a write site may disappear from it but not be added.
 *
 *   node scripts/audit-direct-ledger-stock-writers.mjs          # summary
 *   node scripts/audit-direct-ledger-stock-writers.mjs --json   # per file counts
 *   node scripts/audit-direct-ledger-stock-writers.mjs --lines  # file:line list
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const OWNED_TABLES = {
  inventory: {
    camel: "inventory",
    owners: [
      "server/inventoryHelper.ts",
      "server/inventoryHelperHelpers.ts",
      "server/inventoryHelperReceiptOutcome.ts",
      "server/inventoryHelperCreateNegativeLayer.ts",
      "server/services/inventory/value-exact-reversal/exactValueInventory.ts",
      "server/services/inventory/inventory-balance-writes/inventoryBalanceWrites.ts",
      "server/services/inventory/inventory-balance-writes/inventoryRowWrites.ts",
    ],
  },
  voucher_entries: {
    camel: "voucherEntries",
    owners: [
      "server/services/accounting/voucher/voucherPostingService.ts",
      "server/services/accounting/replaceVoucherEntriesTx.ts",
      "server/services/accounting/engineRounding.ts",
      "server/services/accounting/voucher-entry-writes/voucherEntryWrites.ts",
      "server/services/accounting/voucher-entry-writes/voucherEntryRepairWrites.ts",
    ],
  },
  factory_bales: {
    camel: "factoryBales",
    owners: [
      "server/services/factory/factoryStockState.ts",
      "server/services/factory/factory-stock-writes/factoryBaleWrites.ts",
      "server/services/factory/factory-stock-writes/factoryBaleDetailWrites.ts",
      "server/services/factory/factory-stock-writes/factoryStockRepairWrites.ts",
    ],
  },
  factory_raw_stock: {
    camel: "factoryRawStock",
    owners: [
      "server/services/factory/factoryStockState.ts",
      "server/services/factory/factory-stock-writes/factoryRawStockWrites.ts",
      "server/services/factory/factory-stock-writes/factoryStockRepairWrites.ts",
    ],
  },
};

const SKIP_DIRS = new Set(["node_modules", "startup-schema", "migrations"]);

function listServerFiles(dir = path.join(projectRoot, "server"), out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) listServerFiles(path.join(dir, entry.name), out);
      continue;
    }
    if (!/\.(?:ts|mjs)$/.test(entry.name) || entry.name.endsWith(".test.ts") || entry.name.endsWith(".d.ts")) continue;
    out.push(path.join(dir, entry.name));
  }
  return out;
}

function lineOf(source, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (source.charCodeAt(i) === 10) line += 1;
  return line;
}

const DRIZZLE_WRITE = /\.(?:insert|update|delete)\(\s*(?:schema\.)?(\w+)\s*\)/g;
// Upper or lower case, never mixed: "Update factory_bales" is a comment.
const SQL_WRITE =
  /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|insert\s+into|update|delete\s+from)\s+(?:public\.)?"?(\w+)"?/g;

/** Where the source writes the table, through Drizzle or in SQL. */
function writeIndexes(source, table, camel) {
  const drizzle = [...source.matchAll(DRIZZLE_WRITE)].filter((match) => match[1] === camel);
  const sql = [...source.matchAll(SQL_WRITE)].filter((match) => match[1] === table);
  return [...drizzle, ...sql].map((match) => match.index);
}

/** Every direct write site: { table, file, line }. With `includeOwners`, the owning modules' own writes too. */
export function findDirectWriters({ includeOwners = false } = {}) {
  const sites = [];
  for (const absolute of listServerFiles()) {
    const file = path.relative(projectRoot, absolute).split(path.sep).join("/");
    const source = fs.readFileSync(absolute, "utf8");
    for (const [table, { camel, owners }] of Object.entries(OWNED_TABLES)) {
      if (!includeOwners && owners.includes(file)) continue;
      for (const index of writeIndexes(source, table, camel)) {
        sites.push({ table, file, line: lineOf(source, index) });
      }
    }
  }
  return sites.sort((a, b) => a.table.localeCompare(b.table) || a.file.localeCompare(b.file) || a.line - b.line);
}

/** { [table]: { [file]: count } } */
export function directWriterCounts(sites = findDirectWriters()) {
  const counts = {};
  for (const table of Object.keys(OWNED_TABLES)) counts[table] = {};
  for (const site of sites) counts[site.table][site.file] = (counts[site.table][site.file] ?? 0) + 1;
  return counts;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sites = findDirectWriters();
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(directWriterCounts(sites), null, 2));
  } else if (process.argv.includes("--lines")) {
    for (const site of sites) console.log(`${site.table}\t${site.file}:${site.line}`);
  } else {
    const counts = directWriterCounts(sites);
    for (const [table, files] of Object.entries(counts)) {
      const total = Object.values(files).reduce((sum, n) => sum + n, 0);
      console.log(`${table.padEnd(18)} ${String(total).padStart(4)} sites in ${Object.keys(files).length} files`);
    }
  }
}
