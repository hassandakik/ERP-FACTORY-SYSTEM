import type Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { firstRow, resultRows } from "./lib/queryResult";
import { clearResolvedNegativeLayers } from "./services/inventory/clearResolvedNegativeLayers";
import { exactValueReceipt, planInventoryAdjustment } from "./services/inventory/stock-batch/inventoryMovementPlan";
import {
  createNegativeLayer,
  type AdjustInventoryOptions,
  type AdjustInventoryResult,
  type InventoryRow,
  type TxOrDb,
} from "./inventoryHelperCreateNegativeLayer";
import { settleNegativeLayers } from "./inventoryHelperReceiptOutcome";
export { reverseInventoryByExactValue, type ExactReversalResult } from "./inventoryHelperHelpers";
export type { AdjustInventoryOptions, AdjustInventoryResult } from "./inventoryHelperCreateNegativeLayer";

// ─────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────

/**
 * Core inventory costing function (policy in the module comment above).
 *
 *  - deltaQty > 0: a receipt at incomingRate (or options.incomingValue);
 *    without either it is received at the row's cost memory.
 *  - deltaQty < 0: an issue at the row's cost; beyond zero it goes short at
 *    the cost memory and records a negative layer for the new shortage.
 *  - deltaQty = 0: no-op.
 *
 * The result's valueDelta is what the ledger posts to Inventory; a receipt's
 * shortageSettlementVariance is what it posts to COGS.
 */
export async function adjustInventory(
  tx: TxOrDb,
  locationId: number,
  stockItemId: number,
  deltaQty: number,
  companyId: number,
  incomingRate?: number,
  sourceVoucherType?: string,
  sourceVoucherId?: number,
  options: AdjustInventoryOptions = {}
): Promise<AdjustInventoryResult> {
  const lockResult = await tx.execute(sql`
    SELECT id, quantity, average_rate, total_value
    FROM inventory
    WHERE location_id = ${locationId} AND stock_item_id = ${stockItemId}
    FOR UPDATE
  `);
  const existing = firstRow<InventoryRow>(lockResult);
  const plan = planInventoryAdjustment(existing, { locationId, stockItemId, deltaQty, incomingRate, options });
  if (plan.settlement) {
    await settleNegativeLayers(tx, locationId, stockItemId, plan.settlement.quantity, plan.settlement.rate);
  }

  if (existing) {
    await tx.execute(sql`
      UPDATE inventory
      SET quantity     = ${plan.write.quantity},
          average_rate = ${plan.write.averageRate},
          total_value  = ${plan.write.totalValue},
          last_updated = NOW()
      WHERE id = ${existing.id}
    `);
  } else {
    // No row yet. A concurrent transaction may insert the same row between
    // the SELECT above and this INSERT; then nothing is inserted and the
    // movement is re-applied against the row it wrote (now locked by us),
    // so both movements are costed exactly.
    const inserted = await tx.execute(sql`
      INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value, last_updated)
      VALUES (${companyId}, ${locationId}, ${stockItemId}, ${plan.write.quantity},
              ${plan.write.averageRate}, ${plan.write.totalValue}, NOW())
      ON CONFLICT (location_id, stock_item_id) DO NOTHING
      RETURNING id
    `);
    if (resultRows<{ id: number }>(inserted).length === 0) {
      return adjustInventory(
        tx,
        locationId,
        stockItemId,
        deltaQty,
        companyId,
        incomingRate,
        sourceVoucherType,
        sourceVoucherId,
        options
      );
    }
  }

  if (plan.shortage) {
    await createNegativeLayer(
      tx,
      companyId,
      locationId,
      stockItemId,
      plan.shortage.qty,
      plan.shortage.rate,
      sourceVoucherType,
      sourceVoucherId
    );
  }
  // Legacy reversals may leave shortage metadata after units return to zero
  // or positive stock. Never allow that metadata to settle a later receipt.
  await clearResolvedNegativeLayers(tx, companyId, locationId, stockItemId, plan.write.quantity);

  return plan.result;
}

/** Receives stock at an exact value (see AdjustInventoryOptions.incomingValue). */
export async function receiveInventoryAtValue(
  tx: TxOrDb,
  params: {
    locationId: number;
    stockItemId: number;
    quantity: Decimal.Value;
    value: Decimal.Value;
    companyId: number;
    sourceVoucherType?: string;
    sourceVoucherId?: number;
    captureExactReceiptImage?: boolean;
  }
): Promise<AdjustInventoryResult> {
  const { deltaQty, options } = exactValueReceipt(params);
  return adjustInventory(
    tx,
    params.locationId,
    params.stockItemId,
    deltaQty,
    params.companyId,
    undefined,
    params.sourceVoucherType,
    params.sourceVoucherId,
    options
  );
}
