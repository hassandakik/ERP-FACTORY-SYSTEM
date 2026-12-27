import { db } from "../../../db";
import { factoryBales, factoryBaleProducts } from "@shared/schema";
import { and, desc, eq, type SQL } from "drizzle-orm";
import { withCurrentBaleOrderState } from "../baleCurrentOrderState";

interface LoadProductLocationBalesInput {
  conditions: SQL<unknown>[];
  productId: number;
  companyId: number;
}

export async function loadProductLocationBales({ conditions, productId, companyId }: LoadProductLocationBalesInput) {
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
    .where(and(...conditions))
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
