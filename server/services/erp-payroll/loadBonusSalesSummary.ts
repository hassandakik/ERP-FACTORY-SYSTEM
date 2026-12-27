import { db } from "../../db";
import { sql, eq, and, type SQL } from "drizzle-orm";
import { salesItems, vouchers, locations } from "@shared/schema";

interface LoadBonusSalesSummaryInput {
  conditions: SQL<unknown>[];
  locId: number;
}

export async function loadBonusSalesSummary({ conditions, locId }: LoadBonusSalesSummaryInput) {
  const result = await db
    .select({
      totalSalesAmount: sql<string>`COALESCE(SUM(${salesItems.totalSales}), 0)`,
      totalQuantity: sql<string>`COALESCE(SUM(${salesItems.quantity}), 0)`,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(and(...conditions));
  const loc = await db.select({ name: locations.name }).from(locations).where(eq(locations.id, locId)).limit(1);
  return {
    totalSalesAmount: result[0]?.totalSalesAmount ?? "0",
    totalQuantity: result[0]?.totalQuantity ?? "0",
    locationName: loc[0]?.name ?? "",
  };
}
