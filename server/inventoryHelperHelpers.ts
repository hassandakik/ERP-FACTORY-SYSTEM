// Extracted from ./inventoryHelper.ts
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { logger } from "./lib/logger";
import { firstRow } from "./lib/queryResult";
import {
  QTY_DP,
  QTY_EPSILON,
  RATE_DP,
  VALUE_DP,
  ZERO,
  createNegativeLayer,
  incrementalShortage,
  money,
  toDecimal,
  type Dec,
  type InventoryRow,
  type TxOrDb,
} from "./inventoryHelperCreateNegativeLayer";

export interface ExactReversalResult {
  previousQuantity: number;
  newQuantity: number;
  previousTotalValue: number;
  newTotalValue: number;
  /** Signed change of the stored total_value (2dp): minus the value reversed. */
  valueDelta: string;
}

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

  const currentQty = toDecimal(existing.quantity);
  const currentValue = money(toDecimal(existing.total_value));
  const currentRate = toDecimal(existing.average_rate);

  const reverseQty = toDecimal(qtyToReverse);
  const reverseValue = money(toDecimal(valueToReverse));

  let newQty = currentQty.minus(reverseQty);
  if (newQty.abs().lt(QTY_EPSILON)) newQty = ZERO;
  const newValue = currentValue.minus(reverseValue);

  const newRate = reversalRate(newQty, newValue, currentRate);

  const shortageQty = incrementalShortage(currentQty, newQty);
  const layerCompanyId = companyId ?? existing.company_id;
  if (shortageQty.gt(QTY_EPSILON) && layerCompanyId) {
    const provisionalRate = shortageRate(newRate, reverseQty, reverseValue, negativeLayerRateOverride);
    await createNegativeLayer(
      tx,
      layerCompanyId,
      locationId,
      stockItemId,
      shortageQty,
      provisionalRate,
      sourceVoucherType,
      sourceVoucherId
    );
  }

  await tx.execute(sql`
    UPDATE inventory
    SET quantity     = ${newQty.toFixed(QTY_DP)},
        average_rate = ${newRate.toFixed(RATE_DP)},
        total_value  = ${newValue.toFixed(VALUE_DP)},
        last_updated = NOW()
    WHERE id = ${existing.id}
  `);

  return {
    previousQuantity: currentQty.toNumber(),
    newQuantity: newQty.toNumber(),
    previousTotalValue: currentValue.toNumber(),
    newTotalValue: newValue.toNumber(),
    valueDelta: newValue.minus(currentValue).toFixed(VALUE_DP),
  };
}

function reversalRate(quantity: Dec, value: Dec, currentRate: Dec) {
  const matchingSign = (quantity.gt(ZERO) && value.gt(ZERO)) || (quantity.isNegative() && value.isNegative());
  const rate = matchingSign ? value.dividedBy(quantity) : currentRate;
  return rate.isNegative() ? ZERO : rate;
}

function shortageRate(rate: Dec, qty: Dec, value: Dec, override?: Decimal.Value) {
  if (override !== undefined) return toDecimal(override).abs();
  if (rate.gt(ZERO)) return rate;
  return qty.gt(ZERO) ? value.dividedBy(qty).abs() : ZERO;
}
