// Extracted from ./registerStockEntryRoute.ts
import { automaticPriorityModeEnabled } from "../../../services/factory/customer-orders/priority-auto-allocation/priorityAutoAllocation";
import { PRIORITY_SCAN_LOCK_NAMESPACE } from "../../../services/factory/customer-orders/priority-scan-queue/priorityScanQueue";
import { resolveStockEntryProductionAttributions } from "../../../services/factory/stockEntryProductionAttribution";
import { stockEntryCutoverTx } from "../../../services/factory/stockImportPolicy";
import {
  factoryBaleProducts,
  factoryBales,
  factoryBaleSequences,
  factoryCategories,
  factoryMixBatches,
} from "@shared/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { MoneyDecimal, parseMoneyInput } from "../../../lib/money";
import type Decimal from "decimal.js";
import {
  assertStockEntryHasCostedMixTx,
  baleCostFromMix,
  FACTORY_COST_SCALE,
  mixCostForPressing,
  stockEntryBaleCost,
} from "../../../services/factory/bale-cost-basis/baleCostBasis";
import type { DbTransaction } from "../../../db";
import type { parseStockEntryRequest } from "./parseStockEntryRequest";
import { factoryBaleReferenceMaxSql } from "../../../lib/factoryBaleReferenceMax";
import { addFactoryBalesTx } from "../../../services/factory/factory-stock-writes/factoryBaleWrites";

export async function insertStockEntryBalesTx(
  {
    companyId,
    mixBatchId,
    items,
    erpLocationId,
  }: Pick<
    Extract<Awaited<ReturnType<typeof parseStockEntryRequest>>, { done: false }>,
    "companyId" | "mixBatchId" | "items" | "erpLocationId"
  >,
  tx: DbTransaction,
  effectiveDateStr: string
) {
  // Serialize the mode decision itself with Settings ON/OFF changes and
  // priority configuration edits. Never take stock/proforma locks first.
  // Even with the feature OFF, a concurrent toggle must not change the
  // mode midway through a Stock Entry batch.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${PRIORITY_SCAN_LOCK_NAMESPACE}, ${companyId})`);
  const automaticMode = await automaticPriorityModeEnabled(tx, companyId);
  // Wave 18 C: once the cut-over applies on the business date, an entry
  // dated before the cut-over date is refused, with or without a mix.
  await stockEntryCutoverTx(tx, companyId, effectiveDateStr);
  let mixBatch = null;
  if (mixBatchId) {
    const [mb] = await tx
      .select()
      .from(factoryMixBatches)
      .where(and(eq(factoryMixBatches.id, mixBatchId), eq(factoryMixBatches.companyId, companyId)))
      .for("update");
    if (!mb) throw new Error("Mix batch not found");
    mixBatch = mb;
  }
  // Wave 11: bales from a mix cost weight × its USD cost per kg (refused
  // under perpetual inventory when the mix has none); bales with no mix
  // cost their product's production price per bale.
  const mixCostPerKg = mixBatch ? await mixCostForPressing(tx, companyId, effectiveDateStr, mixBatch) : null;

  const totalExpected = items.reduce((sum: number, item) => sum + parseInt(item.quantity || item.qty || "1"), 0);

  const [seqRecord] = await tx
    .select()
    .from(factoryBaleSequences)
    .where(eq(factoryBaleSequences.companyId, companyId))
    .for("update");

  // Always derive safe floor from actual DB max to handle stale sequences
  const [maxRow] = await countExistingBales(tx, companyId);
  const dbMax = Math.max((Number(maxRow?.m) || 199999) + 1, 300000);

  let nextNumber: number;
  if (seqRecord) {
    nextNumber = Math.max(seqRecord.nextNumber, dbMax);
    await tx
      .update(factoryBaleSequences)
      .set({ nextNumber: nextNumber + totalExpected })
      .where(eq(factoryBaleSequences.id, seqRecord.id));
  } else {
    nextNumber = dbMax;
    await tx.insert(factoryBaleSequences).values({
      companyId,
      nextNumber: nextNumber + totalExpected,
    });
  }

  const now = new Date();
  let baleIndex = 0;
  let totalWeight: Decimal = new MoneyDecimal(0);
  const productIds: number[] = [];
  for (const item of items) {
    const matchesProductIdIdsIncludes = () => item.productId && !productIds.includes(item.productId);
    if (matchesProductIdIdsIncludes()) productIds.push(item.productId);
  }
  const factoryProducts =
    productIds.length > 0
      ? await tx
          .select()
          .from(factoryBaleProducts)
          .where(and(eq(factoryBaleProducts.companyId, companyId), inArray(factoryBaleProducts.id, productIds)))
      : [];
  const productMap = new Map(factoryProducts.map((p) => [p.id, p]));
  // Wave 17 B (decision 2): with no mix, a bale would take the catalogue
  // production price; refused once the cut-over applies to the entry date.
  if (!mixBatch) {
    await assertStockEntryHasCostedMixTx(
      tx,
      companyId,
      effectiveDateStr,
      items.map((item) => productMap.get(item.productId)?.articleCode ?? null)
    );
  }

  const categoryIdSet = new Set<number>();
  factoryProducts.forEach((p) => {
    if (p.categoryId) categoryIdSet.add(p.categoryId);
  });
  const categoryIds = Array.from(categoryIdSet);
  const factoryCats =
    categoryIds.length > 0
      ? await tx
          .select()
          .from(factoryCategories)
          .where(and(eq(factoryCategories.companyId, companyId), inArray(factoryCategories.id, categoryIds)))
      : [];
  const categoryMap = new Map(factoryCats.map((c) => [c.id, c]));

  // Resolve worker and production-position attribution against the exact
  // stock-entry date. This validates company scope and effective-dated
  // membership, auto-selects a single eligible position, and requires an
  // explicit choice when a worker belongs to multiple positions.
  const productionAttributions = await resolveStockEntryProductionAttributions(tx, companyId, effectiveDateStr, items);

  // ── Build all bale rows in memory, track per-bale metadata for later ──
  const baleValues: (typeof factoryBales.$inferInsert)[] = [];
  const baleProductRefs: (typeof factoryBaleProducts.$inferSelect)[] = [];
  const baleAttributionRefs: Awaited<ReturnType<typeof resolveStockEntryProductionAttributions>>[number][] = [];
  for (const [itemIndex, item] of items.entries()) {
    const resolveEntryTerms = () => {
      const qty = parseInt(item.quantity || item.qty || "1");
      const rawWeight = item.weightPerBale ?? item.weightPerBaleKg ?? "25";
      const parsedWeight = parseMoneyInput(String(rawWeight));
      const weight = parsedWeight && !parsedWeight.isZero() ? parsedWeight : new MoneyDecimal(25);
      const product = productMap.get(item.productId);
      if (!product) throw new Error(`Product ID ${item.productId} not found`);
      return { product, weight, qty };
    };
    const { product, weight, qty } = resolveEntryTerms();
    const resolveCategoryName = () => (product.categoryId ? categoryMap.get(product.categoryId)?.name || null : null);
    const categoryName: string | null = resolveCategoryName();
    const attribution = productionAttributions[itemIndex];
    // production_price is per bale (as the production value report, the
    // daybook and order profit read it), not per kg.
    const resolveBaleCost = () =>
      mixCostPerKg !== null
        ? baleCostFromMix(weight, mixCostPerKg)
        : stockEntryBaleCost(product.productionPrice, weight, product.articleCode);
    const baleCost = resolveBaleCost();
    for (let i = 0; i < qty; i++) {
      const refNum = `REF${String(nextNumber + baleIndex).padStart(6, "0")}`;
      const buildBaleValuesEntry = () => ({
        companyId,
        mixBatchId: mixBatchId || null,
        productId: item.productId,
        erpLocationId,
        baleCode: product.code,
        referenceNumber: refNum,
        articleCode: product.articleCode,
        productName: product.name,
        category: categoryName,
        weightKg: weight.toString(),
        costPerKg: baleCost.costPerKg.toFixed(FACTORY_COST_SCALE),
        totalCost: baleCost.totalCost.toFixed(FACTORY_COST_SCALE),
        status: "IN_STOCK",
        // Entry date controls production attribution/history; finalizedAt is the actual action time.
        finalizedAt: now,
        finalizedBy: attribution.workerId,
        workerName: attribution.workerName,
        stockEntryDate: effectiveDateStr,
      });
      baleValues.push(buildBaleValuesEntry());
      baleProductRefs.push(product);
      baleAttributionRefs.push(attribution);
      totalWeight = totalWeight.plus(weight);
      baleIndex++;
    }
  }
  // ── Single bulk INSERT for all bales ──
  const insertedBales = await addFactoryBalesTx(tx, baleValues);
  return {
    automaticMode,
    mixBatch,
    now,
    totalWeight,
    productMap,
    categoryMap,
    baleProductRefs,
    baleAttributionRefs,
    insertedBales,
  };
}

function countExistingBales(tx: DbTransaction, companyId: number) {
  return tx
    .execute<{ m: number | string }>(sql`SELECT ${factoryBaleReferenceMaxSql(companyId, 100875)} AS m`)
    .then((r) => r.rows);
}
