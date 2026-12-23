/**
 * server/services/pos/deductSaleInventory.ts
 *
 * Authoritative in-transaction stock check, row locks, and inventory deduction
 * for the lines of one POS sale.
 */
import type Decimal from "decimal.js";
import { inArray } from "drizzle-orm";

import { stockItems } from "@shared/schema";
import { relievedValue } from "../accounting/perpetualInventory/saleCogs";
import { inventoryQuantity, inventoryUnitCost, toInventoryDecimal } from "../../lib/inventoryMath";
import { openInventoryBatchTx } from "../inventory/stock-batch/openInventoryBatch";
import { openStockMovementBatchTx } from "../inventory/stock-batch/stockMovementBatch";
import type { DbTransaction } from "../../db";
import type { ValidatedInventoryItem } from "./posSaleTypes";

export interface LockedInventoryResult {
  lockedQty: number;
  costPrice: number;
  /** The exact value the issue took out of inventory (its cost of goods sold). */
  relieved: Decimal;
}

/** One line of the sale, and the canonical movement key it journals under. */
export interface SaleStockLine {
  validatedItem: ValidatedInventoryItem;
  idempotencyKey?: string;
}

/**
 * Locks every row the sale draws on, then deducts line by line: a line that
 * repeats an item is checked and costed on what the line before it left. The
 * results are in line order; nothing is kept when a line is refused.
 */
export async function lockAndDeductInventoryForSaleItems(
  tx: DbTransaction,
  sale: {
    locationId: number;
    companyId: number;
    lines: readonly SaleStockLine[];
    canSellNegativeStock: boolean;
    /** The sale voucher the movements and shortage layers are attributed to. */
    sourceId?: string;
  }
): Promise<LockedInventoryResult[]> {
  const { locationId, companyId, lines, sourceId } = sale;
  const stockItemIds = [...new Set(lines.map(({ validatedItem }) => validatedItem.item.stockItemId))];
  const batch = await openInventoryBatchTx(tx, {
    companyId,
    keys: stockItemIds.map((stockItemId) => ({ locationId, stockItemId })),
    createMissing: true,
  });
  const journal = sourceId
    ? await openStockMovementBatchTx(tx, { companyId, stockItemIds, locationIds: [locationId] })
    : null;
  const itemNames = await stockItemNames(tx, stockItemIds);
  const source = shortageSource(sourceId);

  const results = lines.map(({ validatedItem, idempotencyKey }): LockedInventoryResult => {
    const { item, currentRate, inventoryRecord, saleQty } = validatedItem;
    const locked = batch.balance(locationId, item.stockItemId);
    const lockedQuantity = toInventoryDecimal(locked?.quantity);
    const costPrice = toInventoryDecimal(locked?.average_rate ?? currentRate);
    const requestedQuantity = toInventoryDecimal(saleQty);

    if (lockedQuantity.lessThan(requestedQuantity) && !sale.canSellNegativeStock) {
      const lockedRow = locked && { item_name: itemNames.get(item.stockItemId) };
      throw new Error(
        `Not enough stock for "${lockedRow?.item_name || inventoryRecord?.itemName || item.stockItemId}". Available: ${lockedQuantity.toString()}, requested: ${requestedQuantity.toString()}.`
      );
    }

    const issued = batch.adjust({
      locationId,
      stockItemId: item.stockItemId,
      deltaQty: requestedQuantity.negated().toNumber(),
      ...source,
    });

    // Canonical evidence for the stock this sale issued, on the same transaction
    // that deducted it. The unit cost is the locked average rate the sale was
    // costed at, which is what the sale line records too.
    if (journal && sourceId && idempotencyKey) {
      journal.stage({
        companyId,
        stockItemId: item.stockItemId,
        kind: "issue",
        quantity: inventoryQuantity(requestedQuantity),
        unitCost: inventoryUnitCost(costPrice),
        fromLocationId: locationId,
        occurredAt: new Date().toISOString(),
        source: { sourceType: "pos-sale", sourceId, idempotencyKey },
        // A POS sale may be permitted to go negative by configuration; the
        // journal records what happened rather than re-deciding it.
        allowNegativeStock: true,
      });
    }

    return {
      lockedQty: lockedQuantity.toNumber(),
      costPrice: costPrice.toNumber(),
      relieved: relievedValue(issued),
    };
  });

  await batch.flush();
  await journal?.flush();
  return results;
}

async function stockItemNames(tx: DbTransaction, stockItemIds: number[]): Promise<Map<number, string>> {
  const rows = await tx
    .select({ id: stockItems.id, name: stockItems.name })
    .from(stockItems)
    .where(inArray(stockItems.id, stockItemIds));
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** A shortage layer names the sale voucher only when the source is one. */
function shortageSource(sourceId: string | undefined) {
  const voucherId = sourceId ? Number(sourceId) : Number.NaN;
  return Number.isSafeInteger(voucherId) && voucherId > 0
    ? { sourceVoucherType: "pos-sale", sourceVoucherId: voucherId }
    : {};
}
