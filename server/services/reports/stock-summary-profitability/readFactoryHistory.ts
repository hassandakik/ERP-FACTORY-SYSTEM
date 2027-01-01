import { sql, type SQL } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { sqlArray } from "../../../lib/sqlArray";
import { FACTORY_ROW_HISTORY_VERSION } from "../../audit/factoryRowHistory";
import { isInvoiced } from "./factoryBaleStock";
import { rewindFactoryTable, type FactoryChange, type FactoryState, type FactoryTable } from "./factoryHistory";

/** The columns that decide what is stock, what it cost and what it sold for. */
export const FACTORY_COLUMNS = {
  customer_orders: ["status", "deleted_at", "finalized_at", "invoice_number"],
  customer_order_bales: ["order_id", "bale_id", "price_used"],
  factory_bales: [
    ...["status", "deleted_at", "total_cost", "waste_dispatch_id"],
    ...["product_id", "article_code", "product_name", "category"],
  ],
  factory_raw_stock: ["received_kg", "used_kg", "cost_per_kg_usd", "deleted_at", "container_id", "material_type"],
  factory_mix_batches: ["total_weight_kg", "used_kg", "cost_per_kg", "status", "deleted_at", "batch_code", "name"],
} as const;

export type FactoryTableName = keyof typeof FACTORY_COLUMNS;

export interface FactoryScope {
  companyId: number;
  startDate: string;
  endDate: string;
  timeZone: string;
}

/** The UTC instant a company-local day begins; the history is stamped in UTC. */
const dayStart = (day: SQL, timeZone: string) => sql`((${day}::timestamp AT TIME ZONE ${timeZone}) AT TIME ZONE 'UTC')`;
const periodStart = (scope: FactoryScope) => dayStart(sql`${scope.startDate}::date`, scope.timeZone);
const periodEnd = (scope: FactoryScope) => dayStart(sql`(${scope.endDate}::date + 1)`, scope.timeZone);

/**
 * The first day a period can start: every table must have been recorded before
 * the period began. Null when a table is not recorded at all.
 */
export async function factoryHistoryStart(tx: DbTransaction, timeZone: string): Promise<string | null> {
  const tables = Object.keys(FACTORY_COLUMNS);
  const [row] = resultRows<{ day: string | null; ready: boolean }>(
    await tx.execute(sql`
      SELECT (((MAX(b.baseline_at) AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone})::date + 1)::text AS day,
             COUNT(*) = ${tables.length} AND BOOL_AND((
               SELECT COUNT(*) FROM pg_trigger t
                WHERE t.tgrelid = to_regclass('public.' || b.table_name) AND NOT t.tgisinternal AND t.tgenabled = 'O'
                  AND t.tgname LIKE b.table_name || '\\_row\\_history\\_%') = 3) AS ready
        FROM factory_row_history_baselines b
       WHERE b.version = ${FACTORY_ROW_HISTORY_VERSION}
         AND b.table_name IN (SELECT jsonb_array_elements_text(${JSON.stringify(tables)}::jsonb))
    `)
  );
  return row?.ready ? row.day : null;
}

export async function readFactoryChanges(tx: DbTransaction, table: FactoryTableName, scope: FactoryScope) {
  const columns = sqlArray([...FACTORY_COLUMNS[table]]);
  return resultRows<FactoryChange & Record<string, unknown>>(
    await tx.execute(sql`
      SELECT h.record_id::int AS "recordId", h.op,
             ((h.recorded_at AT TIME ZONE 'UTC') AT TIME ZONE ${scope.timeZone})::date::text AS day,
             h.recorded_at >= ${periodEnd(scope)} AS "afterPeriod",
             (SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each_text(h.old_values) e WHERE e.key = ANY(${columns}))
               AS before
        FROM factory_row_history h
       WHERE h.table_name = ${table} AND h.company_id = ${scope.companyId} AND h.recorded_at >= ${periodStart(scope)}
         AND (h.op <> 'U' OR jsonb_exists_any(h.old_values, ${columns}))
       ORDER BY h.id
    `)
  );
}

/** Current rows with every value as text, the way the history keeps them. */
export async function readFactoryRows(tx: DbTransaction, table: FactoryTableName, where: SQL) {
  const pairs = FACTORY_COLUMNS[table].map(
    (column) => sql`${column}::text, to_jsonb(t.${sql.identifier(column)}) #>> '{}'`
  );
  const rows = resultRows<{ id: number; state: FactoryState }>(
    await tx.execute(sql`
      SELECT t.id, jsonb_build_object(${sql.join(pairs, sql`, `)}) AS state FROM ${sql.identifier(table)} t WHERE ${where}
    `)
  );
  return new Map(rows.map((row) => [row.id, row.state]));
}

export async function readFactoryTable(
  tx: DbTransaction,
  table: Exclude<FactoryTableName, "customer_order_bales">,
  scope: FactoryScope
): Promise<FactoryTable> {
  const changes = await readFactoryChanges(tx, table, scope);
  return rewindFactoryTable(await readFactoryRows(tx, table, sql`t.company_id = ${scope.companyId}`), changes);
}

const idList = (ids: readonly number[]) =>
  sql`(SELECT value::int FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`;

/**
 * Bales that were stock or left it in the period, with their order lines. The
 * many bales sold long ago are left in the database.
 */
export async function readFactoryBales(tx: DbTransaction, scope: FactoryScope, orders: FactoryTable) {
  const baleChanges = await readFactoryChanges(tx, "factory_bales", scope);
  const lineChanges = await readFactoryChanges(tx, "customer_order_bales", scope);
  const settled = (state: FactoryState | undefined) => state !== undefined && isInvoiced(state);
  const movingOrders = [...new Set([...orders.current.keys(), ...orders.opening.keys()])].filter(
    (id) => !settled(orders.current.get(id)) || !settled(orders.opening.get(id)) || !settled(orders.closing.get(id))
  );
  const changedLines = lineChanges.map((change) => change.recordId);
  const removedBales = lineChanges.flatMap((change) => (change.before?.bale_id ? [Number(change.before.bale_id)] : []));
  const changedBales = [...new Set([...baleChanges.map((change) => change.recordId), ...removedBales])];
  const bales = await readFactoryRows(
    tx,
    "factory_bales",
    sql`t.company_id = ${scope.companyId} AND (
      t.status IN ('PENDING_PRESSING', 'IN_STOCK', 'RESERVED_FOR_ORDER', 'RESERVED_FOR_DISPATCH', 'LOST')
      OR t.id IN ${idList(changedBales)}
      OR t.id IN (SELECT l.bale_id FROM customer_order_bales l
                   WHERE l.order_id IN ${idList(movingOrders)} OR l.id IN ${idList(changedLines)}))`
  );
  const lines = await readFactoryRows(
    tx,
    "customer_order_bales",
    sql`EXISTS (SELECT 1 FROM customer_orders o WHERE o.id = t.order_id AND o.company_id = ${scope.companyId})
      AND (t.bale_id IN ${idList([...bales.keys()])} OR t.id IN ${idList(changedLines)})`
  );
  return { bales: rewindFactoryTable(bales, baleChanges), lines: rewindFactoryTable(lines, lineChanges) };
}
