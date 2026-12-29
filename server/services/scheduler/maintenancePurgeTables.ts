// The tables the 30-day soft-delete purge clears with one rule each (see ./maintenancePurgeOldSoftDeletes.ts).
import type { PoolClient } from "pg";
import { logger } from "../../lib/logger";
import { auditedPurgeDelete, runIsolatedPurgeUnit } from "./maintenancePurgeOldSoftDeletesHelpers";

/** A column that holds the id of the purged row without a foreign key, or a child table's link to it. */
type RowLink = { table: string; column: string };

type PurgeTable = {
  table: string;
  /** SQL condition (alias `t`) of rows that are accounting history and stay. */
  keep?: string;
  /**
   * Set for tables whose rows carry history in child tables that the database
   * would delete or blank along with the row. Such a row stays while any table
   * still names it, except its own setup rows listed here; those are removed
   * with it and audited.
   */
  ownRows?: RowLink[];
  /** Links without a foreign key, which the database cannot report. */
  unlinkedReferences?: RowLink[];
};

/**
 * Wave 18 (B): the purge keeps an account or party that is history — named on
 * any voucher line (live or deleted voucher) or holding a non-zero opening.
 * `column` is the voucher_entries column that names the row.
 */
function accountHistoryKeep(column: string): string {
  return `COALESCE(t.opening_balance, 0) <> 0 OR EXISTS (SELECT 1 FROM voucher_entries ve WHERE ve.${column} = t.id)`;
}

const PURGE_TABLES: PurgeTable[] = [
  { table: "stock_groups" },
  {
    table: "locations",
    ownRows: [
      { table: "stock_item_location_prices", column: "location_id" },
      { table: "user_locations", column: "location_id" },
    ],
    unlinkedReferences: [
      { table: "customer_order_bales_history", column: "location_id" },
      { table: "factory_ground_scan_items", column: "location_id" },
      { table: "factory_physical_bale_deletions", column: "original_location_id" },
      { table: "factory_production_sessions", column: "location_id" },
      { table: "historical_sales_cost_repair_rows", column: "location_id" },
      { table: "inventory_value_movements", column: "location_id" },
      { table: "retail_active_holds", column: "location_id" },
      { table: "sp_stock_movements", column: "location_id" },
    ],
  },
  { table: "ledger_accounts", keep: accountHistoryKeep("ledger_account_id") },
  { table: "employees" },
  { table: "customers", keep: accountHistoryKeep("customer_id") },
  { table: "suppliers", keep: accountHistoryKeep("supplier_id") },
  { table: "bank_accounts", keep: accountHistoryKeep("bank_account_id") },
  { table: "factory_categories" },
  { table: "factory_bale_products" },
  {
    table: "factory_containers",
    ownRows: [],
    unlinkedReferences: [
      { table: "factory_container_tracking_checks", column: "container_id" },
      { table: "factory_container_tracking_events", column: "container_id" },
    ],
  },
  { table: "factory_raw_stock" },
  { table: "factory_raw_material_adjustments" },
  // Bale references and deletion evidence remain available for supervised re-entry.
  // Never automatically purge factory_bales: printed labels are long-lived physical identifiers.
  { table: "customer_proformas" },
  {
    table: "customer_orders",
    ownRows: [
      { table: "customer_order_expected_lines", column: "order_id" },
      { table: "customer_order_extra_expected_lines", column: "order_id" },
      { table: "customer_order_priority_scan_configs", column: "order_id" },
    ],
    unlinkedReferences: [
      { table: "customer_dispatch_batches", column: "final_order_id" },
      { table: "customer_order_bales_history", column: "order_id" },
      { table: "factory_bale_order_status_repairs", column: "completed_order_id" },
      { table: "factory_container_plan_allocations", column: "order_id" },
      { table: "factory_dispatch_erp_po_receipts", column: "factory_order_id" },
      { table: "factory_finalized_sale_returns", column: "order_id" },
      { table: "factory_priority_auto_allocations", column: "order_id" },
      { table: "factory_priority_scan_history", column: "order_id" },
      { table: "factory_v3_loads", column: "customer_order_id" },
    ],
  },
];

/**
 * SQL conditions (alias `t`), one per link, that are true while another row
 * still names this one. They are read from the database's own foreign keys, so
 * a table added later is covered without a change here. Without `ownRows` only
 * the links that would make the delete fail count.
 */
async function referenceConditions(client: PoolClient, target: PurgeTable): Promise<string[]> {
  const links = await client.query<{ condition: string }>(
    `SELECT format('EXISTS (SELECT 1 FROM %s r WHERE %s)', fk.conrelid::regclass,
                   (SELECT string_agg(format('r.%I = t.%I', child.attname, parent.attname), ' AND ')
                      FROM unnest(fk.conkey, fk.confkey) AS pair(child_no, parent_no)
                      JOIN pg_attribute child ON child.attrelid = fk.conrelid AND child.attnum = pair.child_no
                      JOIN pg_attribute parent ON parent.attrelid = fk.confrelid AND parent.attnum = pair.parent_no)
                  ) AS condition
       FROM pg_constraint fk
      WHERE fk.contype = 'f'
        AND fk.confrelid = to_regclass($1)
        AND (fk.confdeltype IN ('a', 'r') OR $2::boolean)
        AND fk.conrelid::regclass::text <> ALL ($3::text[])
      ORDER BY fk.conname`,
    [target.table, target.ownRows !== undefined, (target.ownRows ?? []).map((link) => link.table)]
  );
  return [
    ...links.rows.map((link) => link.condition),
    ...(target.unlinkedReferences ?? []).map(
      (link) => `EXISTS (SELECT 1 FROM ${link.table} r WHERE r.${link.column} = t.id)`
    ),
  ];
}

/**
 * The ids no other row names. Each link is its own statement over all remaining
 * ids, so the database reads a large table without an index once, not once per
 * id: one of them holds millions of rows and a combined condition timed out.
 */
async function unreferencedIds(client: PoolClient, target: PurgeTable, due: number[]): Promise<number[]> {
  let ids = due;
  for (const referenced of await referenceConditions(client, target)) {
    if (ids.length === 0) break;
    const free = await client.query<{ id: number }>(
      `SELECT t.id FROM ${target.table} t WHERE t.id = ANY($1::int[]) AND NOT ${referenced} ORDER BY t.id`,
      [ids]
    );
    ids = free.rows.map((row) => row.id);
  }
  return ids;
}

async function countDue(client: PoolClient, table: string, where: string, cutoff: string): Promise<number> {
  const result = await client.query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM ${table} t WHERE ${where}`, [
    cutoff,
  ]);
  return Number(result.rows[0]?.count ?? 0);
}

async function purgeTable(client: PoolClient, target: PurgeTable, cutoff: string): Promise<void> {
  const { table, keep } = target;
  let removable = "t.deleted_at IS NOT NULL AND t.deleted_at < $1";
  if (keep) {
    const retained = await countDue(client, table, `${removable} AND (${keep})`, cutoff);
    if (retained > 0) {
      logger.warn(`[Purge] Deleted ${table} rows with voucher lines or an opening balance were retained.`, {
        retained,
      });
    }
    removable += ` AND NOT (${keep})`;
  }

  // The lock keeps a new record from naming one of these rows until they are gone.
  const due = await client.query<{ id: number }>(
    `SELECT t.id FROM ${table} t WHERE ${removable} ORDER BY t.id FOR UPDATE`,
    [cutoff]
  );
  const ids = await unreferencedIds(
    client,
    target,
    due.rows.map((row) => row.id)
  );
  const retained = due.rows.length - ids.length;
  if (retained > 0) {
    logger.info(`[Purge] Deleted ${table} rows that other records still use were retained.`, { retained });
  }
  if (ids.length === 0) return;
  for (const link of target.ownRows ?? []) {
    await auditedPurgeDelete(client, link.table, `t.${link.column} = ANY($1::int[])`, [ids]);
  }
  const removed = await auditedPurgeDelete(
    client,
    table,
    `t.id = ANY($1::int[]) AND ${removable.replace("$1", "$2")}`,
    [ids, cutoff]
  );
  logger.info(`[Purge] Permanently deleted ${removed} ${table} row(s) older than 30 days.`);
}

/**
 * Each table is isolated so an unexpected problem in one table does not roll
 * back unrelated cleanup completed by the same scheduled run. A row that is
 * still in use stays on its own; the other rows of its table are still removed.
 * Every row the purge removes is audited (the row as it was) in the same
 * transaction as its delete.
 */
export async function purgeSimpleTables(client: PoolClient, cutoff: string): Promise<void> {
  for (const target of PURGE_TABLES) {
    await runIsolatedPurgeUnit(client, target.table, () => purgeTable(client, target, cutoff));
  }
}
