/** What the transfer journal repair reads before and after it writes. */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { firstRow } from "../../../lib/queryResult";
import type { TransferJournalGap } from "./transferJournalGaps";

const idList = (ids: Iterable<number>) =>
  sql.join(
    [...new Set(ids)].map((id) => sql`${id}`),
    sql`, `
  );

/** Every location where a transfer's lines and its journal disagree: `transfer:item:location` -> missing quantity. */
export async function readTransferDifferences(tx: DbTransaction, companyId: number, transferIds: number[]) {
  const result = await tx.execute<{ place: string; missing: string }>(sql`
    WITH transfer AS (
      SELECT t.id, t.voucher_id, t.source_location_id, t.destination_location_id
        FROM stock_transfer_vouchers t JOIN vouchers v ON v.id = t.voucher_id
       WHERE t.id IN (${idList(transferIds)}) AND v.company_id = ${companyId}
         AND v.deleted_at IS NULL AND NOT v.optional AND t.inventory_applied
    ), moved AS (
      SELECT t.id, i.stock_item_id, COALESCE(i.source_location_id, t.source_location_id) AS location_id, -i.quantity AS quantity
        FROM transfer t JOIN stock_transfer_items i ON i.transfer_id = t.id
      UNION ALL
      SELECT t.id, i.stock_item_id, t.destination_location_id, i.quantity
        FROM transfer t JOIN stock_transfer_items i ON i.transfer_id = t.id
      UNION ALL
      SELECT t.id, m.stock_item_id, m.location_id, -m.quantity_delta
        FROM transfer t JOIN canonical_stock_movements m ON m.company_id = ${companyId} AND (
          (m.source_type = 'stock-transfer' AND m.source_id = t.id::text) OR
          (m.source_type IN ('stock-transfer-import', 'stock-transfer-import-multi-source',
             'voucher_stock_transfer_edit_reverse', 'voucher_stock_transfer_edit_apply')
           AND m.source_id = t.voucher_id::text))
    )
    SELECT id || ':' || stock_item_id || ':' || location_id AS place, trim_scale(SUM(quantity))::text AS missing
      FROM moved GROUP BY id, stock_item_id, location_id HAVING SUM(quantity) <> 0
  `);
  return new Map(result.rows.map((row) => [row.place, row.missing]));
}

/** How many of the transfers are still posted transfers of the company. */
export async function countPostedTransfers(tx: DbTransaction, companyId: number, transferIds: number[]) {
  const result = await tx.execute<{ id: number }>(sql`
    SELECT t.id FROM stock_transfer_vouchers t JOIN vouchers v ON v.id = t.voucher_id
     WHERE t.id IN (${idList(transferIds)}) AND v.company_id = ${companyId}
       AND v.deleted_at IS NULL AND NOT v.optional AND t.inventory_applied
     FOR UPDATE OF t, v
  `);
  return result.rows.length;
}

/** The recorded issue that left the gap: the missing movement happened with it. */
export async function readOpeningIssue(tx: DbTransaction, companyId: number, gap: TransferJournalGap) {
  const key = `stock-transfer:${gap.transferId}:rev${gap.openedByRevision}:issue:${gap.stockItemId}`;
  return firstRow<{ id: string; occurredAt: string }>(
    await tx.execute(sql`
      SELECT MAX(id)::text AS id, to_char(MAX(occurred_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "occurredAt"
        FROM canonical_stock_movements
       WHERE company_id = ${companyId} AND idempotency_key = ${key}
      HAVING COUNT(*) = 2
    `)
  );
}

/** The last journal row already counted in the company's stock valuation snapshot. */
export async function readValuationCutoff(tx: DbTransaction, companyId: number): Promise<number> {
  const row = firstRow<{ cutoff: string }>(
    await tx.execute(sql`
      SELECT movement_cutoff_id::text AS cutoff FROM phase3_inventory_valuation_cutovers WHERE company_id = ${companyId}
    `)
  );
  if (!row) throw new Error("transfer-journal-repair-no-valuation-snapshot");
  return Number(row.cutoff);
}

/**
 * Two unused ids in a row, both below `before`: the first after the movement at
 * `near`, or else the last ones before it.
 */
export async function findUnusedIdPair(tx: DbTransaction, near: number, before: number): Promise<number | null> {
  const row = firstRow<{ id: string }>(
    await tx.execute(sql`
      SELECT (id + 1)::text AS id
        FROM (SELECT id, LEAD(id) OVER (ORDER BY id) AS next_id FROM canonical_stock_movements) journal
       WHERE next_id - id > 2 AND id + 2 < ${before}
       ORDER BY id < ${near}, ABS(id - ${near}) LIMIT 1
    `)
  );
  return row ? Number(row.id) : null;
}

/** Stock on hand minus the snapshot and the journal after it, for each place a gap touches. */
export async function readStockAgainstJournal(
  tx: DbTransaction,
  companyId: number,
  gaps: readonly TransferJournalGap[]
) {
  const places = gaps.flatMap((gap) => [
    sql`(${gap.stockItemId}::int, ${gap.sourceLocationId}::int)`,
    sql`(${gap.stockItemId}::int, ${gap.destinationLocationId}::int)`,
  ]);
  const result = await tx.execute<{ place: string; stock: string; difference: string }>(sql`
    WITH place(item, location) AS (SELECT DISTINCT * FROM (VALUES ${sql.join(places, sql`, `)}) listed),
    totals AS (
      SELECT p.item, p.location,
        COALESCE((SELECT SUM(i.quantity) FROM inventory i
          WHERE i.company_id = ${companyId} AND i.stock_item_id = p.item AND i.location_id = p.location), 0) AS stock,
        COALESCE((SELECT SUM(b.quantity) FROM phase3_inventory_valuation_baselines b
          WHERE b.company_id = ${companyId} AND b.stock_item_id = p.item AND b.location_id = p.location), 0) +
        COALESCE((SELECT SUM(m.quantity_delta) FROM canonical_stock_movements m
          WHERE m.company_id = ${companyId} AND m.stock_item_id = p.item AND m.location_id = p.location
            AND m.id > (SELECT movement_cutoff_id FROM phase3_inventory_valuation_cutovers WHERE company_id = ${companyId})
        ), 0) AS journal
      FROM place p
    )
    SELECT item || ':' || location AS place, trim_scale(stock)::text AS stock, trim_scale(stock - journal)::text AS difference
      FROM totals ORDER BY item, location
  `);
  return result.rows;
}
