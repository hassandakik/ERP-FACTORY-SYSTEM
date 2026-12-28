/**
 * Writes of factory_bales and factory_raw_stock by the jobs that run on a plain
 * PostgreSQL client: the approved historical cost replay and its undo, the
 * opening-balance assignment, the connector's pressing batch and the start-up
 * repairs.
 *
 * Each returns the number of rows it changed. The caller owns the transaction
 * and refuses when that is not the number it approved.
 */
import type { ReplayQueryExecutor } from "../historical-replay/types";

export interface ReplayedBaleCost {
  baleId: number;
  costPerKg: string | null;
  totalCost: string | null;
}

const changedRows = (result: { rowCount?: number | null }): number => result.rowCount ?? 0;

/** Sets a bale's replayed cost. With `mixBatchId`, only while the bale still belongs to that mix batch (or to none). */
export async function replayFactoryBaleCost(
  client: ReplayQueryExecutor,
  companyId: number,
  bale: ReplayedBaleCost & { mixBatchId?: number | null; activeOnly?: boolean }
): Promise<number> {
  const result = await client.query(
    `UPDATE factory_bales SET cost_per_kg = $1, total_cost = $2, updated_at = NOW()
      WHERE id = $3 AND company_id = $4
        AND ($5::boolean IS NOT TRUE OR mix_batch_id IS NOT DISTINCT FROM $6::int)
        AND ($7::boolean IS NOT TRUE OR deleted_at IS NULL)`,
    [
      bale.costPerKg,
      bale.totalCost,
      bale.baleId,
      companyId,
      bale.mixBatchId !== undefined,
      bale.mixBatchId ?? null,
      bale.activeOnly ?? false,
    ]
  );
  return changedRows(result);
}

/** Sets a raw-stock row's replayed USD cost while it still belongs to the container. */
export async function replayFactoryRawStockUsdCost(
  client: ReplayQueryExecutor,
  companyId: number,
  row: { rawStockId: number; containerId: number; costPerKgUsd: string | null; activeOnly?: boolean }
): Promise<number> {
  const result = await client.query(
    `UPDATE factory_raw_stock SET cost_per_kg_usd = $1
      WHERE id = $2 AND company_id = $3 AND container_id = $4
        AND ($5::boolean IS NOT TRUE OR deleted_at IS NULL)`,
    [row.costPerKgUsd, row.rawStockId, companyId, row.containerId, row.activeOnly ?? false]
  );
  return changedRows(result);
}

/** Puts both of a raw-stock row's recorded costs back. */
export async function restoreFactoryRawStockCosts(
  client: ReplayQueryExecutor,
  companyId: number,
  row: { rawStockId: number; costPerKg: string | null; costPerKgUsd: string | null }
): Promise<number> {
  const result = await client.query(
    `UPDATE factory_raw_stock SET cost_per_kg = $1, cost_per_kg_usd = $2 WHERE id = $3 AND company_id = $4`,
    [row.costPerKg, row.costPerKgUsd, row.rawStockId, companyId]
  );
  return changedRows(result);
}

/** Gives an unassigned bale in stock its mix batch and cost. */
export async function assignFactoryBaleToMix(
  client: ReplayQueryExecutor,
  companyId: number,
  bale: ReplayedBaleCost & { mixBatchId: number }
): Promise<number> {
  const result = await client.query(
    `UPDATE factory_bales SET mix_batch_id = $1, cost_per_kg = $2, total_cost = $3, updated_at = NOW()
      WHERE id = $4 AND company_id = $5 AND mix_batch_id IS NULL AND status = 'IN_STOCK' AND deleted_at IS NULL`,
    [bale.mixBatchId, bale.costPerKg, bale.totalCost, bale.baleId, companyId]
  );
  return changedRows(result);
}

/** Consumes `kg` of a container's raw-stock row. */
export async function consumeFactoryRawStock(
  client: ReplayQueryExecutor,
  companyId: number,
  row: { rawStockId: number; containerId: number; kg: string }
): Promise<number> {
  const result = await client.query(
    `UPDATE factory_raw_stock SET used_kg = used_kg + $1
      WHERE id = $2 AND company_id = $3 AND container_id = $4 AND deleted_at IS NULL`,
    [row.kg, row.rawStockId, companyId, row.containerId]
  );
  return changedRows(result);
}

export interface PendingPressingBales {
  batchId: number;
  product: { id: number; code: string; article_code: string | null; name: string };
  weightKg: string;
  referenceNumbers: string[];
}

/** Adds a pressing batch's bales, one per reference, waiting to be pressed. */
export async function addPendingPressingBales(
  client: ReplayQueryExecutor,
  companyId: number,
  bales: PendingPressingBales
): Promise<number> {
  const result = await client.query(
    `INSERT INTO factory_bales
       (company_id, pressing_batch_id, product_id, bale_code, reference_number, article_code, product_name, weight_kg, status)
     SELECT $1, $2, $3, $4, ref, $5, $6, $7, 'PENDING_PRESSING' FROM unnest($8::text[]) AS ref`,
    [
      companyId,
      bales.batchId,
      bales.product.id,
      bales.product.code,
      bales.product.article_code,
      bales.product.name,
      bales.weightKg,
      bales.referenceNumbers,
    ]
  );
  return changedRows(result);
}

/** Every company: gives bales that carry a deletion date the DELETED status. Returns their references. */
export async function markDeletedFactoryBales(client: ReplayQueryExecutor): Promise<(string | null)[]> {
  const result = await client.query<{ reference_number: string | null }>(`
    UPDATE factory_bales
       SET status = 'DELETED', updated_at = NOW()
     WHERE deleted_at IS NOT NULL
       AND status != 'DELETED'
    RETURNING reference_number
  `);
  return result.rows.map((row) => row.reference_number);
}

/**
 * Every company: marks bales of completed orders SOLD again where an older
 * writer put them back in stock, and logs each one. A bale that an unfinished
 * order also holds is left for a person to decide. Returns how many moved.
 */
export async function sellCompletedOrderFactoryBales(client: ReplayQueryExecutor): Promise<number> {
  const result = await client.query(`
      WITH candidates AS (
        SELECT fb.id, fb.company_id, MIN(co.id) AS completed_order_id
          FROM factory_bales fb
          JOIN customer_order_bales cob ON cob.bale_id = fb.id
          JOIN customer_orders co ON co.id = cob.order_id
         WHERE fb.status = 'IN_STOCK'
           AND fb.deleted_at IS NULL
           AND co.company_id = fb.company_id
           AND co.deleted_at IS NULL
           AND co.status IN ('FINALIZED', 'DISPATCHED', 'SOLD')
           AND NOT EXISTS (
             SELECT 1
               FROM customer_order_bales open_cob
               JOIN customer_orders open_order ON open_order.id = open_cob.order_id
              WHERE open_cob.bale_id = fb.id
                AND open_order.company_id = fb.company_id
                AND open_order.deleted_at IS NULL
                AND open_order.status IN ('DRAFT', 'LOADING', 'PENDING_VERIFICATION', 'VERIFIED')
           )
         GROUP BY fb.id, fb.company_id
      ), changed AS (
        UPDATE factory_bales fb
           SET status = 'SOLD', updated_at = NOW()
          FROM candidates c
         WHERE fb.id = c.id
           AND fb.company_id = c.company_id
           AND fb.status = 'IN_STOCK'
           AND fb.deleted_at IS NULL
        RETURNING fb.id, fb.company_id
      ), logged AS (
        INSERT INTO factory_bale_order_status_repairs
          (bale_id, company_id, completed_order_id, old_status, new_status)
        SELECT changed.id, changed.company_id, candidates.completed_order_id, 'IN_STOCK', 'SOLD'
          FROM changed
          JOIN candidates ON candidates.id = changed.id
        ON CONFLICT (bale_id) DO NOTHING
        RETURNING bale_id
      )
      SELECT bale_id FROM logged
    `);
  return changedRows(result);
}
