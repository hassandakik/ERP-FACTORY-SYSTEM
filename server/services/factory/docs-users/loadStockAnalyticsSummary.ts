import { db } from "../../../db";
import { sql, eq, and } from "drizzle-orm";
import { factoryRawStock, factoryBales } from "@shared/schema";
import { toMoney } from "../../../lib/money";

export async function loadStockAnalyticsSummary(companyId: number) {
  const [rawReceived] = await db
    .select({
      totalCost: sql<string>`COALESCE(SUM(${factoryRawStock.receivedKg} * ${factoryRawStock.costPerKgUsd}), '0')`,
      totalKg: sql<string>`COALESCE(SUM(${factoryRawStock.receivedKg}), '0')`,
    })
    .from(factoryRawStock)
    .where(eq(factoryRawStock.companyId, companyId));

  // Closing stock = remaining raw material (not yet used) + bale stock in stock
  const [rawRemaining] = await db
    .select({
      remainingCost: sql<string>`COALESCE(SUM((${factoryRawStock.receivedKg} - ${factoryRawStock.usedKg}) * ${factoryRawStock.costPerKgUsd}), '0')`,
      remainingKg: sql<string>`COALESCE(SUM(${factoryRawStock.receivedKg} - ${factoryRawStock.usedKg}), '0')`,
    })
    .from(factoryRawStock)
    .where(eq(factoryRawStock.companyId, companyId));

  const [baleStock] = await db
    .select({
      totalCost: sql<string>`COALESCE(SUM(${factoryBales.totalCost}), '0')`,
      totalWeightKg: sql<string>`COALESCE(SUM(${factoryBales.weightKg}), '0')`,
      count: sql<number>`COUNT(${factoryBales.id})`,
    })
    .from(factoryBales)
    .where(and(eq(factoryBales.companyId, companyId), eq(factoryBales.status, "IN_STOCK")));

  const openingStock = toMoney(rawReceived?.totalCost).toNumber();
  const closingRaw = toMoney(rawRemaining?.remainingCost).toNumber();
  const closingBales = toMoney(baleStock?.totalCost).toNumber();
  const closingStock = closingRaw + closingBales;
  return {
    openingStock,
    closingStock,
    detail: {
      rawReceived: { cost: openingStock, kg: toMoney(rawReceived?.totalKg).toNumber() },
      rawRemaining: { cost: closingRaw, kg: toMoney(rawRemaining?.remainingKg).toNumber() },
      balesInStock: {
        cost: closingBales,
        kg: toMoney(baleStock?.totalWeightKg).toNumber(),
        count: baleStock?.count ?? 0,
      },
    },
  };
}
