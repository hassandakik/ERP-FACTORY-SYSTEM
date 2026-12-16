import { type DbTransaction } from "../../../db";
import { salesItems } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";
import { clearOldSaleRecords } from "./reverseOriginalSaleInventory";
export async function removeChangedItems(
  tx: DbTransaction,
  voucherId: number,
  changedOldItems: readonly { id: number }[],
  preservedCount: number
) {
  if (!preservedCount) await clearOldSaleRecords(tx, voucherId);
  else if (changedOldItems.length)
    await tx.delete(salesItems).where(
      and(
        eq(salesItems.voucherId, voucherId),
        inArray(
          salesItems.id,
          changedOldItems.map((row) => row.id)
        )
      )
    );
}
