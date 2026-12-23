// Extracted from ./inventoryHelper.ts
import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { logger } from "./lib/logger";
import { firstRow } from "./lib/queryResult";
import { createNegativeLayer, type InventoryRow, type TxOrDb } from "./inventoryHelperCreateNegativeLayer";
import { planExactReversal, type ExactReversalResult } from "./services/inventory/stock-batch/inventoryMovementPlan";
export type { ExactReversalResult } from "./services/inventory/stock-batch/inventoryMovementPlan";

/**
 * Reverse an exact qty + value previously written to inventory.
 * Used for voucher reversals — does not recalculate moving average.
 *
 * Design (wave 11):
 *  - Subtracts qtyToReverse and valueToReverse exactly, with no clamp: the
 *    ledger removes exactly the value the reversed document posted, so the
 *    sub-ledger does too. A reversal that takes the row short leaves the
 *    negative value the reversed receipt had restored (negative-stock
 *    policy); one that leaves a residual on an emptied row keeps it, and the
 *    next movement on the row carries it (stockValuation reports it).
 *  - averageRate is the remaining average while stock is held, else the
 *    cost memory is kept.
 *  - If the reversal pushes qty below zero, a negative layer is created for
 *    only the incremental shortage so repeated reversals remain symmetric.
 *    The layer's company is the row's own when the caller passes none.
 */
export async function reverseInventoryByExactValue(
  tx: TxOrDb,
  locationId: number,
  stockItemId: number,
  qtyToReverse: number,
  valueToReverse: Decimal.Value,
  companyId?: number,
  sourceVoucherType?: string,
  sourceVoucherId?: number,
  negativeLayerRateOverride?: Decimal.Value
): Promise<ExactReversalResult | null> {
  const lockResult = await tx.execute(sql`
    SELECT id, company_id, quantity, average_rate, total_value
    FROM inventory
    WHERE location_id = ${locationId} AND stock_item_id = ${stockItemId}
    FOR UPDATE
  `);
  const existing = firstRow<InventoryRow & { company_id: number }>(lockResult);
  if (!existing) {
    logger.warn(`[reverseInventoryByExactValue] No inventory row to reverse: loc=${locationId} item=${stockItemId}`);
    return null;
  }

  const plan = planExactReversal(existing, qtyToReverse, valueToReverse, negativeLayerRateOverride);
  const layerCompanyId = companyId ?? existing.company_id;
  if (plan.shortage && layerCompanyId) {
    await createNegativeLayer(
      tx,
      layerCompanyId,
      locationId,
      stockItemId,
      plan.shortage.qty,
      plan.shortage.rate,
      sourceVoucherType,
      sourceVoucherId
    );
  }

  await tx.execute(sql`
    UPDATE inventory
    SET quantity     = ${plan.write.quantity},
        average_rate = ${plan.write.averageRate},
        total_value  = ${plan.write.totalValue},
        last_updated = NOW()
    WHERE id = ${existing.id}
  `);

  return plan.result;
}
