/**
 * server/services/pos/edit/reverseOriginalSaleInventory.ts
 *
 * Reversal of the original sale's inventory movements and removal of the old
 * sale rows before an edited sale is rebuilt.
 */
import Decimal from "decimal.js";
import type { DbTransaction } from "../../../db";
import type { SalesItemRow, VoucherRow } from "./posEditSaleTypes";
import { salesItems } from "@shared/schema";
import { eq } from "drizzle-orm";
import { inventoryQuantity, inventoryUnitCost, toInventoryDecimal } from "../../../lib/inventoryMath";
import { createDatabaseStockMovementAdapter } from "../../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";
import { restorePosSaleInventoryForReversal } from "../../inventory/value-exact-reversal/exactValueInventory";
import { saleLineValuesTx } from "../../inventory/value-exact-reversal/valueExactReversal";

export { restorePosSaleInventoryForReversal };

const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();
const ZERO = new Decimal(0);
const VALUE_DP = 2;

function decimal(value: string | number | null | undefined): Decimal {
  if (value === null || value === undefined || value === "") return ZERO;
  const parsed = new Decimal(value);
  return parsed.isFinite() ? parsed : ZERO;
}

type ReversedSaleLine = Pick<SalesItemRow, "id" | "stockItemId" | "quantity" | "costPrice"> &
  Partial<Pick<SalesItemRow, "totalCost" | "valueMoved">>;

/** The value the old sale line recorded as issued (value_moved, else total_cost or qty × cost_price). */
function originalDocumentValue(oldItem: ReversedSaleLine): Decimal {
  return oldItem.valueMoved != null
    ? decimal(oldItem.valueMoved)
    : decimal(oldItem.totalCost ?? decimal(oldItem.quantity).times(decimal(oldItem.costPrice)).toFixed(2)).abs();
}

/**
 * Restore the old POS issue without treating the reversal as new stock.
 *
 * The normal incoming-stock path settles every negative layer FIFO. That is
 * correct for a receipt, but wrong for an edit: an edit must not consume a
 * shortage merely because an unrelated historical layer happens to be older.
 */
export async function reverseOriginalSaleInventory(
  tx: DbTransaction,
  existingVoucher: Pick<VoucherRow, "id" | "companyId" | "locationId">,
  oldSalesItems: ReversedSaleLine[],
  canonicalRevision?: number,
  onRestatementResidual?: (item: { stockItemId: number; locationId: number; value: Decimal }) => void
): Promise<Decimal> {
  // Wave 11: each line comes back with the value it relieved (value_moved;
  // legacy lines: the COGS journal pro rata, else total_cost / qty × cost_price).
  const values = await saleLineValuesTx(tx, existingVoucher.companyId, existingVoucher.id, oldSalesItems);
  let subLedgerDelta = ZERO;
  for (const oldItem of oldSalesItems) {
    const oldQuantity = toInventoryDecimal(oldItem.quantity);
    const entry = values.get(oldItem.id);
    // A sale without a location has no inventory row to restore into.
    const locationId = existingVoucher.locationId;
    if (locationId == null) throw Object.assign(new Error(), { code: "POS_SALE_REVERSAL_INVENTORY_MISSING" });
    const restored = await restorePosSaleInventoryForReversal(tx, {
      companyId: existingVoucher.companyId,
      locationId,
      stockItemId: oldItem.stockItemId,
      quantity: oldQuantity.toNumber(),
      voucherId: existingVoucher.id,
      value: entry?.value,
      exact: entry?.exact,
    });
    const actualRestore = new Decimal(restored.newTotalValue.toFixed(VALUE_DP)).minus(
      restored.previousTotalValue.toFixed(VALUE_DP)
    );
    subLedgerDelta = subLedgerDelta.plus(actualRestore);
    // Only restoration in excess of the old recorded issue is an additional
    // movement when the sale lines are rewritten at their effective date.
    if (onRestatementResidual && existingVoucher.locationId != null) {
      const value = actualRestore.minus(originalDocumentValue(oldItem)).toDecimalPlaces(VALUE_DP);
      if (!value.isZero())
        onRestatementResidual({
          stockItemId: oldItem.stockItemId,
          locationId: existingVoucher.locationId,
          value,
        });
    }

    // Include the sales_item id in the canonical identity. A valid sale can
    // contain more than one row for the same stock item, and each row must post
    // its own reversal instead of being mistaken for an idempotent replay.
    if (canonicalRevision !== undefined && !oldQuantity.isZero()) {
      await postStockMovementTx(
        tx,
        {
          companyId: existingVoucher.companyId,
          stockItemId: oldItem.stockItemId,
          kind: "receipt",
          quantity: inventoryQuantity(oldQuantity),
          unitCost: inventoryUnitCost(toInventoryDecimal(oldItem.costPrice)),
          toLocationId: existingVoucher.locationId,
          occurredAt: new Date().toISOString(),
          source: {
            sourceType: "pos-sale",
            sourceId: String(existingVoucher.id),
            idempotencyKey: `pos-sale:${existingVoucher.id}:rev${canonicalRevision}:reverse:${oldItem.stockItemId}:line:${oldItem.id}`,
          },
          allowNegativeStock: true,
        },
        canonicalStockMovementAdapter
      );
    }
  }
  return subLedgerDelta;
}

/** Removes the old sale lines; the voucher lines are rewritten by rebuildSaleAccountingEntries. */
export async function clearOldSaleRecords(tx: DbTransaction, voucherId: number): Promise<void> {
  await tx.delete(salesItems).where(eq(salesItems.voucherId, voucherId));
}
