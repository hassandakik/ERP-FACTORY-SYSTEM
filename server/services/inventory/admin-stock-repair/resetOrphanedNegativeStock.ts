import { and, asc, eq, exists, not, sql } from "drizzle-orm";
import { inventory, locations, salesItems, stockItems, vouchers } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { setInventoryValuationTx } from "../inventory-balance-writes/inventoryBalanceWrites";
import { stockRepairFailure, type StockRepairFailure } from "./stockRepairFailure";

const IS_NEGATIVE = sql`CAST(${inventory.quantity} AS DECIMAL) < 0`;

/** A sale of the item at the row's location, in the row's company. */
const saleOf = (executor: Pick<DbTransaction, "select">) =>
  executor
    .select({ id: salesItems.id })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.locationId, inventory.locationId),
        eq(salesItems.stockItemId, inventory.stockItemId),
        eq(vouchers.companyId, inventory.companyId)
      )
    );

/** Resets one row if it is still negative and unexplained once locked. Returns the quantity it held. */
async function resetRowTx(tx: DbTransaction, companyId: number, id: number): Promise<string | undefined> {
  const ofRow = and(eq(inventory.id, id), eq(inventory.companyId, companyId), IS_NEGATIVE);
  const [row] = await tx.select().from(inventory).where(ofRow).for("update");
  if (!row) return undefined;
  // A new statement, so it sees a sale that committed while this waited for the lock.
  const [explained] = await tx
    .select({ id: inventory.id })
    .from(inventory)
    .where(and(ofRow, exists(saleOf(tx))));
  if (explained) return undefined;
  await setInventoryValuationTx(tx, {
    companyId,
    locationId: row.locationId,
    stockItemId: row.stockItemId,
    before: row,
    quantity: "0",
    averageRate: row.averageRate,
    totalValue: "0",
    overrideSourceType: "fix-sales-inventory",
  });
  return row.quantity;
}

/**
 * Sets negative stock that no sale at its location explains to zero, keeping
 * the row's cost. Each row is locked, checked again and written with its
 * evidence in a transaction of its own; rows a sale explains are never locked.
 */
export async function resetOrphanedNegativeStock(companyId: number) {
  const negative = and(eq(inventory.companyId, companyId), IS_NEGATIVE);
  const negativeInventoryFound = await db.$count(inventory, negative);
  const orphans = await db
    .select({
      id: inventory.id,
      locationId: inventory.locationId,
      stockItemId: inventory.stockItemId,
      locationName: locations.name,
      stockItemName: stockItems.name,
    })
    .from(inventory)
    .leftJoin(locations, eq(inventory.locationId, locations.id))
    .leftJoin(stockItems, eq(inventory.stockItemId, stockItems.id))
    .where(and(negative, not(exists(saleOf(db)))))
    .orderBy(asc(inventory.locationId), asc(inventory.stockItemId));

  const cleaned = [];
  const failed: StockRepairFailure[] = [];
  for (const { id, locationId, stockItemId, locationName, stockItemName } of orphans) {
    try {
      const oldQuantity = await db.transaction((tx) => resetRowTx(tx, companyId, id));
      if (oldQuantity === undefined) continue;
      cleaned.push({
        id,
        locationName,
        stockItemName,
        oldQuantity,
        action: "Reset to 0 (orphaned negative inventory)",
      });
    } catch (error: unknown) {
      failed.push(stockRepairFailure({ locationId, stockItemId }, error));
    }
  }
  return { cleaned, failed, negativeInventoryFound };
}
