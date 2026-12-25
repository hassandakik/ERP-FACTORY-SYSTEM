import { and, eq } from "drizzle-orm";
import { inventory } from "@shared/schema";
import { db } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import {
  divideInventoryValues,
  inventoryMoney,
  inventoryQuantity,
  inventoryUnitCost,
  type InventoryNumericInput,
} from "../../../lib/inventoryMath";
import { setInventoryValuationTx } from "../inventory-balance-writes/inventoryBalanceWrites";
import { isUnrecordableRate, stockRepairFailure, type StockRepairFailure } from "./stockRepairFailure";

type StoredBalance = { quantity: string; averageRate: string; totalValue: string };

type RebuiltBalance = {
  locationId: number;
  stockItemId: number;
  /** The row the difference was calculated from; undefined when there was none. */
  read: StoredBalance | undefined;
  expectedQty: InventoryNumericInput;
  expectedValue: InventoryNumericInput;
};

const LOCKED_COLUMNS = {
  id: inventory.id,
  quantity: inventory.quantity,
  averageRate: inventory.averageRate,
  totalValue: inventory.totalValue,
};

const isSameBalance = (read: StoredBalance | undefined, locked: StoredBalance | undefined) =>
  read?.quantity === locked?.quantity &&
  read?.averageRate === locked?.averageRate &&
  read?.totalValue === locked?.totalValue;

/**
 * Overwrites every balance that differs from its documents, in one
 * transaction. Rows are locked by location, then item, as documents lock them.
 * A balance created, changed or removed since it was read refuses the whole
 * rebuild; one whose rate the evidence cannot hold is left alone and reported.
 */
export async function applyRebuiltInventory(companyId: number, discrepancies: readonly RebuiltBalance[]) {
  const failed: StockRepairFailure[] = [];
  if (discrepancies.length === 0) return { applied: 0, failed };
  const ordered = [...discrepancies].sort((a, b) => a.locationId - b.locationId || a.stockItemId - b.stockItemId);
  await db.transaction(async (tx) => {
    for (const balance of ordered) {
      const { locationId, stockItemId, expectedQty, expectedValue } = balance;
      const [before] = await tx
        .select(LOCKED_COLUMNS)
        .from(inventory)
        .where(
          and(
            eq(inventory.companyId, companyId),
            eq(inventory.locationId, locationId),
            eq(inventory.stockItemId, stockItemId)
          )
        )
        .for("update");
      if (!isSameBalance(balance.read, before)) throw HttpError.coded(409, "INVENTORY_BALANCE_CHANGED");
      try {
        await setInventoryValuationTx(tx, {
          companyId,
          locationId,
          stockItemId,
          before,
          quantity: inventoryQuantity(expectedQty),
          averageRate: inventoryUnitCost(divideInventoryValues(expectedValue, expectedQty)),
          totalValue: inventoryMoney(expectedValue),
          overrideSourceType: "rebuild-inventory",
          refuseIfCreated: true,
        });
      } catch (error: unknown) {
        // Refused before any write, so the transaction goes on.
        if (!isUnrecordableRate(error)) throw error;
        failed.push(stockRepairFailure(balance, error));
      }
    }
  });
  return { applied: discrepancies.length - failed.length, failed };
}
