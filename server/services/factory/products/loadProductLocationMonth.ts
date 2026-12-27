import { db } from "../../../db";
import { factoryBales, factoryBaleProducts } from "@shared/schema";
import { and, eq, isNull, sql, not, inArray, desc } from "drizzle-orm";
import { withCurrentBaleOrderState } from "../baleCurrentOrderState";

interface LoadProductLocationMonthInput {
  companyId: number;
  productId: number;
  locationId: number;
  startDate: Date;
  endDate: Date;
}

export async function loadProductLocationMonth({
  companyId,
  productId,
  locationId,
  startDate,
  endDate,
}: LoadProductLocationMonthInput) {
  const bales = await db
    .select({
      id: factoryBales.id,
      baleCode: factoryBales.baleCode,
      referenceNumber: factoryBales.referenceNumber,
      weightKg: factoryBales.weightKg,
      costPerKg: factoryBales.costPerKg,
      totalCost: factoryBales.totalCost,
      status: factoryBales.status,
      createdAt: factoryBales.createdAt,
    })
    .from(factoryBales)
    .where(
      and(
        eq(factoryBales.companyId, companyId),
        eq(factoryBales.productId, productId),
        eq(factoryBales.erpLocationId, locationId),
        isNull(factoryBales.deletedAt),
        sql`${factoryBales.createdAt} >= ${startDate}`,
        sql`${factoryBales.createdAt} < ${endDate}`,
        not(inArray(factoryBales.status, ["DELETED", "REMOVED"]))
      )
    )
    .orderBy(desc(factoryBales.createdAt));

  const [product] = await db
    .select({ sellingPrice: factoryBaleProducts.sellingPrice })
    .from(factoryBaleProducts)
    .where(and(eq(factoryBaleProducts.id, productId), eq(factoryBaleProducts.companyId, companyId)));
  return {
    bales: await withCurrentBaleOrderState(bales, companyId),
    sellingPrice: product?.sellingPrice || "0",
  };
}
