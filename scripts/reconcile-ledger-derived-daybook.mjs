#!/usr/bin/env node
/**
 * Read-only: compares the ledger-derived Factory daybook and customer balance
 * models (migration 0068) with the rows the old writers stored, on the
 * database in DATABASE_URL, and lists every difference.
 *
 *   node scripts/reconcile-ledger-derived-daybook.mjs [--company <id>] [--json] [--limit <n>]
 *
 * Exit code 0: the derived models equal the stored copies (safe to read the
 * daybook from the ledger, FACTORY_DAYBOOK_SOURCE=ledger, the default).
 * Exit code 1: differences found; they are printed per company and model.
 * Exit code 2: usage or connection error.
 *
 * Runs in one read-only transaction under the maintenance company scope
 * (every company), the same way scripts/audit-database-integrity.mjs does.
 * docs/engineering/ledger-derived-daybook.md explains the columns.
 */
import process from "node:process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { resolveDatabaseSsl } from "../server/lib/databaseSsl.mjs";

export function parseArgs(argv) {
  const options = { companyId: null, json: false, limit: 200 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") options.json = true;
    else if (arg === "--company" || arg === "--limit") {
      const value = Number(argv[i + 1]);
      if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${arg} needs a positive integer`);
      if (arg === "--company") options.companyId = value;
      else options.limit = value;
      i += 1;
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

/**
 * @param {import("pg").ClientBase} client
 * @param {{ companyId?: number | null; limit?: number }} [options]
 */
export async function reconcileLedgerDerivedDaybook(client, { companyId = null, limit = 200 } = {}) {
  await client.query("BEGIN READ ONLY");
  try {
    await client.query("SELECT set_config('app.company_scope_maintenance', 'on', true)");
    const where = companyId == null ? "" : "WHERE company_id = $1";
    const params = companyId == null ? [] : [companyId];
    const summary = await client.query(
      `SELECT company_id, model, family, count(*)::int AS differences
         FROM factory_ledger_derivation_mismatches ${where}
        GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
      params
    );
    const rows = await client.query(
      `SELECT * FROM factory_ledger_derivation_mismatches ${where}
        ORDER BY company_id, model, reference_id, tx_type NULLS FIRST
        LIMIT ${Number(limit)}`,
      params
    );
    return { summary: summary.rows, rows: rows.rows };
  } finally {
    await client.query("ROLLBACK");
  }
}

function printReport({ summary, rows }) {
  if (summary.length === 0) {
    console.log("Ledger-derived daybook and customer balances equal the stored rows: no differences.");
    return;
  }
  console.log("Differences between the stored copies and the ledger:");
  console.table(summary);
  console.log(`First ${rows.length} difference rows (stored_* = old writers, derived_* = ledger):`);
  console.table(
    rows.map((row) => ({
      company: row.company_id,
      model: row.model,
      reference: row.reference_id,
      txType: row.tx_type,
      customer: row.customer_id,
      currency: row.currency,
      stored: row.stored_amount,
      derived: row.derived_amount,
      storedRows: row.stored_rows,
      derivedRows: row.derived_rows,
    }))
  );
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  }
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    ssl: resolveDatabaseSsl(process.env.DATABASE_URL),
  });
  try {
    await client.connect();
    const report = await reconcileLedgerDerivedDaybook(client, options);
    if (options.json) console.log(JSON.stringify(report, null, 2));
    else printReport(report);
    process.exitCode = report.summary.length === 0 ? 0 : 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  } finally {
    await client.end().catch(() => undefined);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
