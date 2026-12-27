import { db } from "../../db";
import { stockItems } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { ZERO, averageRate, type StockTotal } from "./closingStockSummaryData";
import { storage } from "../../storage";

interface CarryForwardClosingStockInput {
  companyId: number;
  aggregatedInventory: Map<number, StockTotal>;
  targetDateStr: string;
}

export async function carryForwardClosingStock({
  companyId,
  aggregatedInventory,
  targetDateStr,
}: CarryForwardClosingStockInput) {
  const allStockItems = await db
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), eq(stockItems.active, true), isNull(stockItems.deletedAt)))
    .execute();

  let itemsUpdated = 0;
  let totalValue = ZERO;

  // Update stock items with calculated historical inventory as new opening stock
  await db.transaction(async (tx) => {
    // First, reset all stock items opening to zero
    for (const item of allStockItems) {
      if (!aggregatedInventory.has(item.id)) {
        await tx
          .update(stockItems)
          .set({
            openingQty: "0",
            openingRate: "0",
            openingValue: "0",
          })
          .where(eq(stockItems.id, item.id));
      }
    }

    // Then update items that have historical inventory
    for (const [stockItemId, data] of Array.from(aggregatedInventory)) {
      await tx
        .update(stockItems)
        .set({
          openingQty: data.quantity.toFixed(3),
          openingRate: averageRate(data).toFixed(2),
          openingValue: data.totalValue.toFixed(2),
        })
        .where(eq(stockItems.id, stockItemId));

      itemsUpdated++;
      totalValue = totalValue.plus(data.totalValue);
    }
  });

  const company = await storage.getCompanyById(companyId);
  return {
    success: true,
    message: `Successfully set opening stock for ${company?.name} as of ${targetDateStr}. ${itemsUpdated} items updated with total value $${totalValue.toFixed(2)}`,
    itemsUpdated,
    totalValue: totalValue.toFixed(2),
    asOfDate: targetDateStr,
  };
}
