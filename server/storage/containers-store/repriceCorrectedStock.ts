import type { DbTransaction } from "../../db";
import {
  inventoryMoney,
  inventoryUnitCost,
  multiplyInventoryValues,
  toInventoryDecimal,
} from "../../lib/inventoryMath";
import { setInventoryValuationTx } from "../../services/inventory/inventory-balance-writes/inventoryBalanceWrites";
import { lockInventoryRow } from "../inventoryRowLock";

/** Values the stock already on hand at the corrected rate, before the offload is added to it. */
export async function repriceCorrectedStock(
  tx: DbTransaction,
  {
    companyId,
    locationId,
    offloadedItemIds,
    inventoryCostCorrections,
  }: {
    companyId: number;
    locationId: number;
    offloadedItemIds: Set<number>;
    inventoryCostCorrections: Array<{ stockItemId: number; correctRate: number }>;
  }
) {
  for (const correction of inventoryCostCorrections) {
    const correctRate = toInventoryDecimal(correction.correctRate);
    if (!correctRate.isPositive() || !offloadedItemIds.has(correction.stockItemId)) continue;
    const correctionRow = await lockInventoryRow(tx, locationId, correction.stockItemId);
    if (!correctionRow) continue;
    const existingQuantity = toInventoryDecimal(correctionRow.quantity);
    if (!existingQuantity.isPositive()) continue;
    const newTotalValue = multiplyInventoryValues(existingQuantity, correctRate);
    await setInventoryValuationTx(tx, {
      companyId: companyId,
      locationId,
      stockItemId: correction.stockItemId,
      before: {
        id: correctionRow.id,
        quantity: correctionRow.quantity,
        averageRate: correctionRow.average_rate,
        totalValue: correctionRow.total_value,
      },
      averageRate: inventoryUnitCost(correctRate),
      totalValue: inventoryMoney(newTotalValue),
    });
  }
}
