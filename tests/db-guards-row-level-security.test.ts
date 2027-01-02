/**
 * Company isolation enforced by the database (row-level security), attacked in SQL.
 *
 * These tables carry a policy that shows a session only the rows of the company
 * it has declared. The test suite normally connects as a superuser, which
 * PostgreSQL exempts from every policy, so a missing or broken policy would
 * never show up in any other test. Here each table is read and written through
 * an ordinary, unprivileged role created inside the transaction (and rolled
 * back with it), with rows of two companies in place:
 *
 *   - with no company declared, the role sees nothing (the policy fails closed);
 *   - with one declared, it sees that company's rows and not the other's;
 *   - it cannot hand its row to the other company, nor delete the other's row.
 */
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import { expectRefused, seedRow, withRollback } from "./helpers/dbGuardHarness";

const POLICY_VIOLATION = "42501";
const PROBE_ROLE = "guard_rls_probe";

/** Tables whose rows are written by triggers for other tables; a session may read and add, never rewrite. */
const READ_AND_APPEND_ONLY = new Set(["factory_row_history"]);

/**
 * Rules added beside a table's company rule (0122): each lets a company read a row
 * that its own records name, save tracking on a container it bought, or keep the
 * months of a lease it rents (0126). Name every addition here, with what it allows
 * (a = add, r = read, w = update).
 */
const NAMED_ROW_POLICIES: Record<string, string[]> = {
  containers: ["containers_linked_buyer_read_policy:r", "containers_linked_buyer_update_policy:w"],
  locations: ["locations_bonus_rate_read_policy:r"],
  property_monthly_ledger: [
    "property_monthly_ledger_shared_lease_insert_policy:a",
    "property_monthly_ledger_shared_lease_read_policy:r",
    "property_monthly_ledger_shared_lease_update_policy:w",
  ],
  property_payments: ["property_payments_shared_lease_read_policy:r"],
  property_units: ["property_units_shared_lease_read_policy:r"],
  suppliers: ["suppliers_named_on_order_read_policy:r"],
};

const ISOLATED_TABLES = [
  "access_policy_change_audit",
  "access_policy_versions",
  "access_role_rules",
  "access_role_templates",
  "access_user_overrides",
  "account_statement_handover_vouchers",
  "account_statement_handovers",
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
  "bank_accounts",
  "cost_center_allocations",
  "cost_center_auto_failures",
  "cost_center_auto_rules",
  "cost_center_historical_batch_items",
  "cost_center_historical_batches",
  "cost_center_monthly_budgets",
  "cost_center_source_overrides",
  "cost_centers",
  "customers",
  "erp_management_period_events",
  "erp_management_source_revisions",
  "factory_attendance_device_people",
  "factory_attendance_devices",
  "factory_attendance_scan_events",
  "factory_attendance_shift_days",
  "factory_dispatch_erp_po_receipts",
  "factory_dispatch_financial_events",
  "factory_dispatch_order_consolidations",
  "factory_dispatch_trip_charges",
  "factory_dispatch_trip_exports",
  "factory_dispatch_trip_financial_bales",
  "factory_dispatch_trip_financials",
  "factory_dispatch_trip_postings",
  "factory_intelligence_observations",
  "factory_intelligence_preferences",
  "factory_intelligence_scenarios",
  "factory_intelligence_setting_events",
  "factory_intelligence_settings",
  "factory_intelligence_stock_reviews",
  "factory_intelligence_targets",
  "factory_master_bales",
  "factory_pending_bales",
  "factory_ref_sacs",
  "factory_row_history",
  "fixed_assets",
  "historical_po_freight_adjustments",
  "inventory",
  "ledger_accounts",
  "properties_cutover_reporting_pairs",
  "property_unit_documents",
  "report_account_group_members",
  "report_account_groups",
  "report_artifacts",
  "report_audit_events",
  "report_deliveries",
  "report_delivery_attempts",
  "report_manual_input_history",
  "report_recipients",
  "report_run_sources",
  "report_run_validations",
  "report_runs",
  "report_schedule_recipients",
  "report_schedules",
  "report_template_versions",
  "report_templates",
  "salary_advance_deduction_sources",
  "stock_groups",
  "stock_items",
  "stock_transfer_order_approval_batch_items",
  "stock_transfer_order_approval_batch_revisions",
  "stock_transfer_order_approval_batches",
  "stock_transfer_order_approval_deliveries",
  "stock_transfer_order_approval_events",
  "stock_transfer_order_approval_settings",
  "stock_transfer_order_approval_workbooks",
  "stock_transfer_order_destination_recipients",
  "voucher_entries",
  "vouchers",
];

/** Tables whose company column is not company_id; each has its own probe below. */
const ERP_COMPANY_SCOPED = new Set(["factory_dispatch_erp_po_receipts"]);
/**
 * Report Builder rows that also name a source company: visible and writable only
 * when both the owning company and the source company are in scope (probed below).
 */
const OWNER_AND_SOURCE_SCOPED = new Set(["report_account_group_members", "report_run_sources"]);
/**
 * Rows shared by two companies (0041, 0053): either company may read the row,
 * and a write must keep both sides in scope (probed below).
 */
const TWO_PARTY_SCOPED: Record<string, readonly [string, string]> = {
  account_statement_handover_vouchers: ["source_company_id", "destination_company_id"],
  account_statement_handovers: ["source_company_id", "destination_company_id"],
  historical_po_freight_adjustments: ["po_company_id", "properties_company_id"],
  properties_cutover_reporting_pairs: ["left_company_id", "right_company_id"],
};
const COMPANY_ID_TABLES = ISOLATED_TABLES.filter(
  (table) => !ERP_COMPANY_SCOPED.has(table) && !OWNER_AND_SOURCE_SCOPED.has(table) && !(table in TWO_PARTY_SCOPED)
);

/**
 * Switches the transaction to an unprivileged role that owns nothing. Triggers
 * are switched off first (only a superuser may), so that a refusal seen
 * afterwards can only have come from a policy.
 */
async function becomeOrdinaryRole(client: PoolClient, table: string): Promise<void> {
  await client.query(`CREATE ROLE ${PROBE_ROLE} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
  await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON "${table}" TO ${PROBE_ROLE}`);
  await client.query("SET LOCAL session_replication_role = replica");
  await client.query(`SET LOCAL ROLE ${PROBE_ROLE}`);
}

async function declareCompany(client: PoolClient, companyId: unknown): Promise<void> {
  await client.query("SELECT set_config('app.current_company_id', $1, true)", [
    companyId === null ? "" : String(companyId),
  ]);
}

async function visibleCompanies(client: PoolClient, table: string, companies: unknown[]): Promise<number[]> {
  const { rows } = await client.query(
    `SELECT DISTINCT company_id FROM "${table}" WHERE company_id = ANY($1::int[]) ORDER BY company_id`,
    [companies]
  );
  return rows.map((row) => Number(row.company_id));
}

/**
 * Check constraints describe what a valid business row looks like, which is
 * not under test here and would need a hand-built row for every table. They are
 * dropped for the length of the transaction so a placeholder row can stand in.
 */
async function dropCheckConstraints(client: PoolClient, table: string): Promise<void> {
  // The table itself and the parents its foreign keys point at, which get placeholder rows too.
  const { rows } = await client.query(
    `SELECT c.conrelid::regclass::text AS table_name, c.conname
       FROM pg_constraint c
      WHERE c.contype = 'c'
        AND c.conrelid IN (
          SELECT $1::regclass
          UNION
          SELECT f.confrelid FROM pg_constraint f WHERE f.contype = 'f' AND f.conrelid = $1::regclass
        )`,
    [table]
  );
  for (const row of rows) {
    await client.query(`ALTER TABLE ${row.table_name} DROP CONSTRAINT "${row.conname}"`);
  }
}

/** With no company declared the policy must give nothing away: no rows, or a refusal to answer at all. */
async function expectClosed(client: PoolClient, table: string, companies: unknown[]): Promise<void> {
  await client.query("SAVEPOINT guard_closed");
  try {
    expect(await visibleCompanies(client, table, companies)).toEqual([]);
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT guard_closed");
    expect((error as Error).message).toContain("app.current_company_id is required for tenant data access");
    return;
  }
  await client.query("RELEASE SAVEPOINT guard_closed");
}

async function twoCompaniesWithRows(client: PoolClient, table: string) {
  await dropCheckConstraints(client, table);
  // Both sides of the attendance foreign key must use the same (id, company_type) pair.
  const typed = table === "factory_attendance_devices" || table === "factory_attendance_shift_days";
  const company = typed ? { company_type: "factory" } : {};
  const mine = Number((await seedRow(client, "companies", company)).id);
  const theirs = Number((await seedRow(client, "companies", company)).id);
  await seedRow(client, table, { ...company, company_id: mine });
  await seedRow(client, table, { ...company, company_id: theirs });
  return { mine, theirs, both: [mine, theirs].sort((a, b) => a - b) };
}

describe("the set of company-isolated tables", () => {
  it("is exactly the tables this suite probes, each with its policy forced on the table owner too", async () => {
    await withRollback(async (client) => {
      const { rows } = await client.query(
        `SELECT c.relname AS table_name, c.relforcerowsecurity AS forced,
                ARRAY(SELECT p.polname || ':' || p.polcmd::text FROM pg_policy p WHERE p.polrelid = c.oid
                       ORDER BY p.polname) AS policies,
                (SELECT bool_and(p.polpermissive) FROM pg_policy p WHERE p.polrelid = c.oid) AS permissive
           FROM pg_class c
          WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relrowsecurity
          ORDER BY c.relname`
      );

      // 0068 added ENABLE-only policies (binding the non-owner runtime role,
      // not the owner); tests/tenant-rls-runtime-role.test.ts covers that set.
      const forced = rows.filter((row) => row.forced);
      expect(forced.map((row) => row.table_name)).toEqual(ISOLATED_TABLES);
      for (const row of rows) {
        // Policies combine with OR: a second one could quietly widen access, so every addition is pinned by name.
        const added = NAMED_ROW_POLICIES[row.table_name] ?? [];
        expect(row.policies, row.table_name).toEqual(expect.arrayContaining(added));
        const own = row.policies.filter((policy: string) => !added.includes(policy));
        expect(own.length, row.table_name).toBe(READ_AND_APPEND_ONLY.has(row.table_name) ? 2 : 1);
      }
    });
  });

  it("is protected by a role check that the test connection would otherwise bypass", async () => {
    await withRollback(async (client) => {
      const { mine, both } = await twoCompaniesWithRows(client, "customers");
      await declareCompany(client, mine);

      // As the superuser the suite connects with, the policy does not apply at all.
      expect(await visibleCompanies(client, "customers", both)).toEqual(both);

      await becomeOrdinaryRole(client, "customers");
      expect(await visibleCompanies(client, "customers", both)).toEqual([mine]);

      // And it is the policy doing that: with it switched off, the same role sees both companies.
      await client.query("RESET ROLE");
      await client.query("ALTER TABLE customers DISABLE ROW LEVEL SECURITY");
      await client.query(`SET LOCAL ROLE ${PROBE_ROLE}`);
      expect(await visibleCompanies(client, "customers", both)).toEqual(both);
    });
  });
});

describe.each(COMPANY_ID_TABLES)("company isolation on %s", (table) => {
  it("shows nothing until a company is declared, then only that company's rows", async () => {
    await withRollback(async (client) => {
      const { mine, theirs, both } = await twoCompaniesWithRows(client, table);
      await becomeOrdinaryRole(client, table);

      await expectClosed(client, table, both);
      await declareCompany(client, null);
      await expectClosed(client, table, both);

      await declareCompany(client, mine);
      expect(await visibleCompanies(client, table, both)).toEqual([mine]);
      await declareCompany(client, theirs);
      expect(await visibleCompanies(client, table, both)).toEqual([theirs]);
    });
  });

  it("cannot touch another company's rows, or hand its own to another company", async () => {
    await withRollback(async (client) => {
      const { mine, theirs, both } = await twoCompaniesWithRows(client, table);
      await becomeOrdinaryRole(client, table);
      await declareCompany(client, mine);

      const removed = await client.query(`DELETE FROM "${table}" WHERE company_id = $1`, [theirs]);
      expect(removed.rowCount).toBe(0);
      const taken = await client.query(`UPDATE "${table}" SET company_id = $1 WHERE company_id = $2`, [mine, theirs]);
      expect(taken.rowCount).toBe(0);

      if (READ_AND_APPEND_ONLY.has(table)) {
        // No update or delete policy exists, so even its own rows cannot be rewritten.
        const rewritten = await client.query(`UPDATE "${table}" SET company_id = $1 WHERE company_id = $2`, [
          theirs,
          mine,
        ]);
        expect(rewritten.rowCount).toBe(0);
        const purged = await client.query(`DELETE FROM "${table}" WHERE company_id = $1`, [mine]);
        expect(purged.rowCount).toBe(0);
      } else {
        await expectRefused(client, `UPDATE "${table}" SET company_id = $1 WHERE company_id = $2`, [theirs, mine], {
          code: POLICY_VIOLATION,
          message: "row-level security policy",
        });
      }

      // Nothing moved: the other company's row is still there when that company looks.
      await declareCompany(client, theirs);
      expect(await visibleCompanies(client, table, both)).toEqual([theirs]);
    });
  });
});

describe("company isolation on factory_dispatch_erp_po_receipts", () => {
  const table = "factory_dispatch_erp_po_receipts";

  async function visibleErpCompanies(client: PoolClient, companies: number[]): Promise<number[]> {
    const { rows } = await client.query(
      `SELECT DISTINCT erp_company_id FROM factory_dispatch_erp_po_receipts
        WHERE erp_company_id = ANY($1::int[]) ORDER BY erp_company_id`,
      [companies]
    );
    return rows.map((row) => Number(row.erp_company_id));
  }

  it("is scoped by the ERP company the receipt was posted to", async () => {
    await withRollback(async (client) => {
      await dropCheckConstraints(client, table);
      const mine = Number((await seedRow(client, "companies")).id);
      const theirs = Number((await seedRow(client, "companies")).id);
      await seedRow(client, table, { erp_company_id: mine });
      await seedRow(client, table, { erp_company_id: theirs });
      const both = [mine, theirs].sort((a, b) => a - b);
      await becomeOrdinaryRole(client, table);

      await declareCompany(client, mine);
      expect(await visibleErpCompanies(client, both)).toEqual([mine]);
      const removed = await client.query("DELETE FROM factory_dispatch_erp_po_receipts WHERE erp_company_id = $1", [
        theirs,
      ]);
      expect(removed.rowCount).toBe(0);
      await expectRefused(
        client,
        "UPDATE factory_dispatch_erp_po_receipts SET erp_company_id = $1 WHERE erp_company_id = $2",
        [theirs, mine],
        { code: POLICY_VIOLATION, message: "row-level security policy" }
      );

      await declareCompany(client, theirs);
      expect(await visibleErpCompanies(client, both)).toEqual([theirs]);
    });
  });
});

describe.each([...OWNER_AND_SOURCE_SCOPED])("owner and source company isolation on %s", (table) => {
  async function visiblePairs(client: PoolClient, companies: number[]): Promise<string[]> {
    const { rows } = await client.query(
      `SELECT company_id, source_company_id FROM "${table}" WHERE company_id = ANY($1::int[])
        ORDER BY company_id, source_company_id`,
      [companies]
    );
    return rows.map((row) => `${row.company_id}:${row.source_company_id}`);
  }

  async function declareScope(client: PoolClient, companyId: number, authorized: number[] = []): Promise<void> {
    await client.query(
      "SELECT set_config('app.current_company_id', $1, true), set_config('app.authorized_company_ids', $2, true)",
      [String(companyId), authorized.join(",")]
    );
  }

  async function seedThreeRows(client: PoolClient) {
    await dropCheckConstraints(client, table);
    const mine = Number((await seedRow(client, "companies")).id);
    const theirs = Number((await seedRow(client, "companies")).id);
    await seedRow(client, table, { company_id: mine, source_company_id: mine });
    await seedRow(client, table, { company_id: theirs, source_company_id: theirs });
    // Owned by mine but reading from theirs: needs theirs in scope as well.
    await seedRow(client, table, { company_id: mine, source_company_id: theirs });
    return { mine, theirs, both: [mine, theirs].sort((a, b) => a - b) };
  }

  it("fails closed, then shows only rows whose owner and source are both in scope", async () => {
    await withRollback(async (client) => {
      const { mine, theirs, both } = await seedThreeRows(client);
      await becomeOrdinaryRole(client, table);
      await expectClosed(client, table, both);

      await declareScope(client, mine);
      expect(await visiblePairs(client, both)).toEqual([`${mine}:${mine}`]);
      await declareScope(client, theirs);
      expect(await visiblePairs(client, both)).toEqual([`${theirs}:${theirs}`]);
      // Only an explicitly authorized source company reveals the cross-company row.
      await declareScope(client, mine, [theirs]);
      expect(await visiblePairs(client, both)).toContain(`${mine}:${theirs}`);
    });
  });

  it("cannot re-point a row at an out-of-scope owner or source company, nor remove another company's rows", async () => {
    await withRollback(async (client) => {
      const { mine, theirs, both } = await seedThreeRows(client);
      await becomeOrdinaryRole(client, table);
      await declareScope(client, mine);

      const removed = await client.query(`DELETE FROM "${table}" WHERE company_id = $1`, [theirs]);
      expect(removed.rowCount).toBe(0);
      const hidden = await client.query(`DELETE FROM "${table}" WHERE source_company_id = $1`, [theirs]);
      expect(hidden.rowCount).toBe(0);
      await expectRefused(
        client,
        `UPDATE "${table}" SET source_company_id = $1 WHERE company_id = $2 AND source_company_id = $2`,
        [theirs, mine],
        { code: POLICY_VIOLATION, message: "row-level security policy" }
      );
      await expectRefused(
        client,
        `UPDATE "${table}" SET company_id = $1 WHERE company_id = $2 AND source_company_id = $2`,
        [theirs, mine],
        { code: POLICY_VIOLATION, message: "row-level security policy" }
      );

      await declareScope(client, theirs, [mine]);
      expect(await visiblePairs(client, both)).toEqual([`${mine}:${mine}`, `${mine}:${theirs}`, `${theirs}:${theirs}`]);
    });
  });
});

describe.each(Object.entries(TWO_PARTY_SCOPED))("two-party company isolation on %s", (table, [left, right]) => {
  async function visiblePairs(client: PoolClient, companies: number[]): Promise<string[]> {
    const { rows } = await client.query(
      `SELECT "${left}" AS l, "${right}" AS r FROM "${table}" WHERE "${left}" = ANY($1::int[]) ORDER BY 1, 2`,
      [companies]
    );
    return rows.map((row) => `${row.l}:${row.r}`);
  }

  async function seedThreeRows(client: PoolClient) {
    await dropCheckConstraints(client, table);
    const mine = Number((await seedRow(client, "companies")).id);
    const theirs = Number((await seedRow(client, "companies")).id);
    await seedRow(client, table, { [left]: mine, [right]: mine });
    await seedRow(client, table, { [left]: theirs, [right]: theirs });
    // Shared by both companies: either may read it.
    await seedRow(client, table, { [left]: mine, [right]: theirs });
    return { mine, theirs, both: [mine, theirs].sort((a, b) => a - b) };
  }

  it("fails closed, then shows only rows in which the declared company takes part", async () => {
    await withRollback(async (client) => {
      const { mine, theirs, both } = await seedThreeRows(client);
      await becomeOrdinaryRole(client, table);

      await client.query("SAVEPOINT guard_closed");
      try {
        expect(await visiblePairs(client, both)).toEqual([]);
        await client.query("RELEASE SAVEPOINT guard_closed");
      } catch (error) {
        await client.query("ROLLBACK TO SAVEPOINT guard_closed");
        expect((error as Error).message).toContain("app.current_company_id is required for tenant data access");
      }

      await declareCompany(client, mine);
      expect(await visiblePairs(client, both)).toEqual([`${mine}:${mine}`, `${mine}:${theirs}`]);
      await declareCompany(client, theirs);
      expect(await visiblePairs(client, both)).toEqual([`${mine}:${theirs}`, `${theirs}:${theirs}`]);
    });
  });

  it("cannot remove another company's rows, nor point a row at a company out of scope", async () => {
    await withRollback(async (client) => {
      const { mine, theirs, both } = await seedThreeRows(client);
      await becomeOrdinaryRole(client, table);
      await declareCompany(client, mine);

      const removed = await client.query(`DELETE FROM "${table}" WHERE "${left}" = $1 AND "${right}" = $1`, [theirs]);
      expect(removed.rowCount).toBe(0);
      // Readable, but writing it back needs both companies in scope.
      await expectRefused(
        client,
        `UPDATE "${table}" SET "${left}" = "${left}" WHERE "${left}" = $1 AND "${right}" = $2`,
        [mine, theirs],
        { code: POLICY_VIOLATION, message: "row-level security policy" }
      );
      await expectRefused(
        client,
        `UPDATE "${table}" SET "${right}" = $1 WHERE "${left}" = $2 AND "${right}" = $2`,
        [theirs, mine],
        { code: POLICY_VIOLATION, message: "row-level security policy" }
      );

      await declareCompany(client, theirs);
      expect(await visiblePairs(client, both)).toEqual([`${mine}:${theirs}`, `${theirs}:${theirs}`]);
    });
  });
});
