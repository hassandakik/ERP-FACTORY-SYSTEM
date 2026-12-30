import { and, eq, min, sql, type SQL } from "drizzle-orm";
import { factoryBaleProducts, factoryBales, factoryCategories, factoryWorkers } from "@shared/schema";
import { db } from "../../../db";
import { toMoney } from "../../../lib/money";

/**
 * The report's bales, counted and weighed per product, worker and mix batch.
 *
 * A year holds tens of thousands of bales but only a few thousand such groups,
 * so PostgreSQL adds them up and only the groups are read and valued. The
 * catalogue, category and worker are joined to the groups, once each. Groups
 * come in the order of their oldest bale, which decides the name shown for an
 * article code that several products share.
 */
export function readProductionBaleGroups(companyId: number, baleConditions: SQL[]) {
  const bales = db
    .select({
      mixBatchId: factoryBales.mixBatchId,
      productId: factoryBales.productId,
      articleCode: factoryBales.articleCode,
      productName: factoryBales.productName,
      finalizedBy: factoryBales.finalizedBy,
      workerName: factoryBales.workerName,
      baleCount: sql<number>`COUNT(*)::int`.as("bale_count"),
      totalWeightKg: sql<string | null>`SUM(${factoryBales.weightKg})::text`.as("total_weight_kg"),
      firstBaleId: min(factoryBales.id).as("first_bale_id"),
    })
    .from(factoryBales)
    .where(and(...baleConditions))
    .groupBy(
      factoryBales.mixBatchId,
      factoryBales.productId,
      factoryBales.articleCode,
      factoryBales.productName,
      factoryBales.finalizedBy,
      factoryBales.workerName
    )
    .as("bales");

  return db
    .select({
      mixBatchId: bales.mixBatchId,
      articleCode: bales.articleCode,
      productName: bales.productName,
      catalogArticleCode: factoryBaleProducts.articleCode,
      catalogProductName: factoryBaleProducts.name,
      baleCount: bales.baleCount,
      totalWeightKg: bales.totalWeightKg,
      productionPrice: factoryBaleProducts.productionPrice,
      sellingPrice: factoryBaleProducts.sellingPrice,
      productId: bales.productId,
      categoryName: factoryCategories.name,
      finalizedBy: bales.finalizedBy,
      baleWorkerName: bales.workerName,
      workerFullName: factoryWorkers.fullName,
    })
    .from(bales)
    .leftJoin(
      factoryBaleProducts,
      and(eq(bales.productId, factoryBaleProducts.id), eq(factoryBaleProducts.companyId, companyId))
    )
    .leftJoin(factoryCategories, eq(factoryBaleProducts.categoryId, factoryCategories.id))
    .leftJoin(factoryWorkers, and(eq(bales.finalizedBy, factoryWorkers.id), eq(factoryWorkers.companyId, companyId)))
    .orderBy(bales.firstBaleId);
}

/** A group's catalogue prices per bale, and the one the report values it at. */
export function cataloguePrices(
  bale: { productionPrice: string | null; sellingPrice: string | null },
  valuationMode: "selling" | "cost"
) {
  const costPrice = toMoney(bale.productionPrice).toNumber();
  const sellingPrice = toMoney(bale.sellingPrice).toNumber();
  return { costPrice, sellingPrice, price: valuationMode === "selling" ? sellingPrice : costPrice };
}
