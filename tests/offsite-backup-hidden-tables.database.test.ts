/**
 * The off-site backup reads live in the maintenance scope. A table whose row rules do
 * not admit that scope would be copied with rows missing, so a new one is refused here.
 */
import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { withRollback } from "./helpers/dbGuardHarness";

const hiddenTables = readFileSync("deploy/offsite-backup/hidden-tables.sql", "utf8");

/** These hold no rows on live. Remove one here once its rule admits the maintenance scope; never add one. */
const KNOWN = [
  "accounting_cash_bank_matches",
  "accounting_cash_bank_statement_lines",
  "accounting_cash_bank_statements",
  "accounting_fiscal_review_policy",
  "accounting_fiscal_review_signoffs",
  "accounting_fiscal_reviewed_closures",
  "accounting_fx_realizations",
  "accounting_open_item_matches",
  "accounting_rental_expense_links",
  "accounting_unified_release_reviews",
  "accounting_unified_rollout_policy",
];

type Client = Parameters<Parameters<typeof withRollback>[0]>[0];

async function hidden(client: Client): Promise<string[]> {
  const { rows } = await client.query<{ table_name: string }>(hiddenTables);
  return rows.map((row) => row.table_name);
}

it("can read every row of every table except the known ones", async () => {
  await withRollback(async (client) => expect(await hidden(client)).toEqual(KNOWN));
});

it("finds a table whose only rule names a company", async () => {
  await withRollback(async (client) => {
    await client.query(`CREATE TABLE backup_probe (company_id integer);
      ALTER TABLE backup_probe ENABLE ROW LEVEL SECURITY;
      ALTER TABLE backup_probe FORCE ROW LEVEL SECURITY;
      CREATE POLICY p ON backup_probe USING (company_id = 1)`);
    expect(await hidden(client)).toContain("backup_probe");
  });
});

it("finds a table with a second rule that narrows the maintenance scope", async () => {
  await withRollback(async (client) => {
    await client.query(`CREATE TABLE backup_probe (company_id integer);
      ALTER TABLE backup_probe ENABLE ROW LEVEL SECURITY;
      ALTER TABLE backup_probe FORCE ROW LEVEL SECURITY;
      CREATE POLICY p ON backup_probe USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = 1)`);
    expect(await hidden(client)).not.toContain("backup_probe");
    await client.query("CREATE POLICY q ON backup_probe AS RESTRICTIVE USING (company_id = 1)");
    expect(await hidden(client)).toContain("backup_probe");
  });
});
