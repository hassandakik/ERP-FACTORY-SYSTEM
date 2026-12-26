import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { firstRow } from "../../../lib/queryResult";
import { clearResolvedNegativeLayers } from "../clearResolvedNegativeLayers";
import { releaseHoldShortage, releaseResolvedNegativeLayers, type InventoryScope } from "./negativeLayerRelease";
import { restoredInventoryCost } from "./restoredInventoryCost";

const ZERO = new Decimal(0);
const QTY_DP = 3;
/** inventory.average_rate is numeric(20,7) since wave 11 (display / cost memory). */
const RATE_DP = 7;
const VALUE_DP = 2;
const QTY_EPSILON = new Decimal("0.0005");

type InventoryRow = {
  id: number;
  quantity: string | number | null;
  average_rate: string | number | null;
  total_value: string | number | null;
};

type RestoreAmounts = { restoreQty: Decimal; restoreValue: Decimal; restoreRate: Decimal };

function decimal(value: string | number | null | undefined): Decimal {
  if (value === null || value === undefined || value === "") return ZERO;
  const parsed = new Decimal(value);
  return parsed.isFinite() ? parsed : ZERO;
}

export interface ExactInventoryRestoreResult {
  previousQuantity: number;
  newQuantity: number;
  previousTotalValue: number;
  newTotalValue: number;
  averageRate: number;
  created: boolean;
  /** Signed change of the stored total_value (2dp): the value restored. */
  valueDelta: string;
}

/**
 * Restore a historical inventory issue using its exact stored quantity and value.
 *
 * This is intentionally different from a normal receipt. It does not recost the
 * historical issue or rebuild value from today's average: the row takes back
 * exactly the quantity and value the issue relieved, because the reversal of the
 * issue's ledger posting (its COGS or stock journal) takes back exactly that
 * value, and the sub-ledger and the INVENTORY account must move together
 * (wave 11). That holds whatever the row's state:
 *   - stock on hand: value + restored value;
 *   - short (negative value under the negative-stock policy): the negative value
 *     moves up by the restored value, and the matching shortage quantity is
 *     released from the negative layer ledger. A historical reversal is not a new
 *     receipt, so no settlement variance is booked: the restored units carry the
 *     value they left with, and the row's average becomes value / quantity.
 * The previous implementation valued a reversal that crossed back above zero at
 * its rate for the newly positive quantity only, dropping the rest of the value
 * from the sub-ledger while the ledger reversal restored all of it.
 */
export function restoreInventoryByExactValue(
  tx: DbTransaction,
  companyId: number,
  locationId: number,
  stockItemId: number,
  quantityToRestore: number,
  valueToRestore: number | string
): Promise<ExactInventoryRestoreResult> {
  return restoreExactInventory(tx, { companyId, locationId, stockItemId }, quantityToRestore, valueToRestore);
}

/** Undo a temporary hold: restore its signed net value and release only its own shortage. */
export function restoreHeldInventoryByExactValue(
  tx: DbTransaction,
  scope: InventoryScope,
  quantityToRestore: number,
  valueToRestore: number | string,
  heldShortageSource: string
): Promise<ExactInventoryRestoreResult> {
  return restoreExactInventory(tx, scope, quantityToRestore, valueToRestore, heldShortageSource);
}

async function restoreExactInventory(
  tx: DbTransaction,
  scope: InventoryScope,
  quantityToRestore: number,
  valueToRestore: number | string,
  heldShortageSource?: string
): Promise<ExactInventoryRestoreResult> {
  const { companyId, locationId, stockItemId } = scope;
  const restoreQty = Decimal.max(decimal(quantityToRestore), ZERO);
  // Kept clamp: a restore puts back what an issue relieved, which is never negative.
  const restoreValue = (
    heldShortageSource ? decimal(valueToRestore) : Decimal.max(decimal(valueToRestore), ZERO)
  ).toDecimalPlaces(VALUE_DP);
  const restoreRate = restoreQty.gt(ZERO) ? restoreValue.dividedBy(restoreQty) : ZERO;

  const lockResult = await tx.execute(sql`
    SELECT id, quantity, average_rate, total_value
    FROM inventory
    WHERE company_id = ${companyId}
      AND location_id = ${locationId}
      AND stock_item_id = ${stockItemId}
    FOR UPDATE
  `);
  const existing = firstRow<InventoryRow>(lockResult);

  const amounts = { restoreQty, restoreValue, restoreRate };
  if (!existing) {
    if (heldShortageSource) throw new Error("The held inventory row is missing");
    return insertRestoredInventory(tx, scope, amounts);
  }

  return updateRestoredInventory(tx, scope, existing, amounts, heldShortageSource);
}

async function insertRestoredInventory(
  tx: DbTransaction,
  { companyId, locationId, stockItemId }: InventoryScope,
  { restoreQty, restoreValue, restoreRate }: RestoreAmounts
): Promise<ExactInventoryRestoreResult> {
  if (restoreQty.isZero()) {
    return {
      previousQuantity: 0,
      newQuantity: 0,
      previousTotalValue: 0,
      newTotalValue: 0,
      averageRate: 0,
      created: false,
      valueDelta: "0.00",
    };
  }

  await tx.execute(sql`
      INSERT INTO inventory
        (company_id, location_id, stock_item_id, quantity, average_rate, total_value, last_updated)
      VALUES
        (${companyId}, ${locationId}, ${stockItemId}, ${restoreQty.toFixed(QTY_DP)},
         ${restoreRate.toFixed(RATE_DP)}, ${restoreValue.toFixed(VALUE_DP)}, NOW())
    `);
  await clearResolvedNegativeLayers(tx, companyId, locationId, stockItemId, restoreQty.toFixed(QTY_DP));

  return {
    previousQuantity: 0,
    newQuantity: restoreQty.toNumber(),
    previousTotalValue: 0,
    newTotalValue: restoreValue.toNumber(),
    averageRate: restoreRate.toNumber(),
    created: true,
    valueDelta: restoreValue.toFixed(VALUE_DP),
  };
}

function calculateRestoredRate(newQty: Decimal, newValue: Decimal, fallback: Decimal): Decimal {
  if (newQty.gt(QTY_EPSILON) && newValue.gt(ZERO)) return newValue.dividedBy(newQty);
  if (newQty.lt(QTY_EPSILON.negated()) && newValue.isNegative()) return newValue.dividedBy(newQty);
  return fallback;
}

async function updateRestoredInventory(
  tx: DbTransaction,
  scope: InventoryScope,
  existing: InventoryRow,
  { restoreQty, restoreValue, restoreRate }: RestoreAmounts,
  heldShortageSource?: string
): Promise<ExactInventoryRestoreResult> {
  const { companyId, locationId, stockItemId } = scope;
  const currentQty = decimal(existing.quantity);
  const currentRate = Decimal.max(decimal(existing.average_rate), ZERO);
  const currentValue = decimal(existing.total_value).toDecimalPlaces(VALUE_DP);
  const newQty = currentQty.plus(restoreQty);
  const shortageResolved = currentQty.isNegative() ? Decimal.min(currentQty.abs(), restoreQty) : ZERO;

  if (heldShortageSource) {
    await releaseHoldShortage(tx, scope, heldShortageSource, shortageResolved);
  } else {
    await releaseResolvedNegativeLayers(tx, scope, shortageResolved);
  }

  const newValue = currentValue.plus(restoreValue);
  const newRate = calculateRestoredRate(newQty, newValue, restoreRate.gt(ZERO) ? restoreRate : currentRate);

  await tx.execute(sql`
    UPDATE inventory
    SET quantity = ${newQty.toFixed(QTY_DP)},
        average_rate = ${Decimal.max(newRate, ZERO).toFixed(RATE_DP)},
        total_value = ${newValue.toFixed(VALUE_DP)},
        last_updated = NOW()
    WHERE id = ${existing.id}
  `);
  if (!heldShortageSource)
    await clearResolvedNegativeLayers(tx, companyId, locationId, stockItemId, newQty.toFixed(QTY_DP));

  return {
    previousQuantity: currentQty.toNumber(),
    newQuantity: newQty.toNumber(),
    previousTotalValue: currentValue.toNumber(),
    newTotalValue: newValue.toNumber(),
    averageRate: newRate.toNumber(),
    created: false,
    valueDelta: restoreValue.toFixed(VALUE_DP),
  };
}

export interface PosSaleInventoryRestoreResult {
  previousQuantity: number;
  newQuantity: number;
  previousTotalValue: number;
  newTotalValue: number;
  averageRate: number;
}

/**
 * Restore inventory previously issued by a POS sale without treating the
 * reversal as a new receipt. Used by edit, single-delete and bulk-delete flows.
 *
 * The regular adjustInventory positive branch settles all negative layers FIFO;
 * that is correct for genuinely new stock but corrupts valuation when used to
 * undo a historical sale while unrelated shortage layers exist.
 */
export async function restorePosSaleInventoryForReversal(
  tx: DbTransaction,
  params: {
    companyId: number;
    locationId: number;
    stockItemId: number;
    quantity: number;
    voucherId: number;
    /**
     * Wave 11: the value the sale relieved (value_moved, or the legacy
     * fallback). Omitted: the stock comes back at the current stored cost.
     */
    value?: Decimal;
    /** False for a legacy estimate: a crossing restore values only the newly positive quantity. */
    exact?: boolean;
  }
): Promise<PosSaleInventoryRestoreResult> {
  const { companyId, locationId, stockItemId, quantity, voucherId } = params;
  const restoreQty = decimal(quantity);
  if (restoreQty.lte(ZERO)) {
    throw Object.assign(new Error(), { code: "POS_SALE_REVERSAL_QUANTITY_INVALID" });
  }

  const lockResult = await tx.execute(sql`
    SELECT id, quantity, average_rate, total_value
    FROM inventory
    WHERE company_id = ${companyId}
      AND location_id = ${locationId}
      AND stock_item_id = ${stockItemId}
    FOR UPDATE
  `);
  const existing = firstRow<InventoryRow>(lockResult);
  if (!existing) {
    throw Object.assign(new Error(), { code: "POS_SALE_REVERSAL_INVENTORY_MISSING" });
  }

  const currentQty = decimal(existing.quantity);
  const currentRate = Decimal.max(decimal(existing.average_rate), ZERO);
  const currentValue = Decimal.max(decimal(existing.total_value), ZERO);
  const newQty = currentQty.plus(restoreQty);
  const shortageResolved = currentQty.isNegative() ? Decimal.min(currentQty.abs(), restoreQty) : ZERO;

  await releaseResolvedNegativeLayers(tx, { companyId, locationId, stockItemId }, shortageResolved, voucherId);

  const { newRate, newValue } = restoredInventoryCost(params, decimal(existing.total_value), {
    currentQty,
    currentRate,
    currentValue,
    restoreQty,
    newQty,
  });

  await tx.execute(sql`
    UPDATE inventory
    SET quantity = ${newQty.toFixed(QTY_DP)},
        average_rate = ${Decimal.max(newRate, ZERO).toFixed(RATE_DP)},
        total_value = ${(params.value !== undefined && params.exact !== false ? newValue : Decimal.max(newValue, ZERO)).toFixed(VALUE_DP)},
        last_updated = NOW()
    WHERE id = ${existing.id}
  `);

  return {
    previousQuantity: currentQty.toNumber(),
    newQuantity: newQty.toNumber(),
    previousTotalValue: decimal(existing.total_value).toNumber(),
    newTotalValue: newValue.toNumber(),
    averageRate: Decimal.max(newRate, ZERO).toNumber(),
  };
}
