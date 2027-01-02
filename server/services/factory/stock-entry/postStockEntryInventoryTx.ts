import { resolveFactoryStockGroup } from "../bales/resolveFactoryStockGroup";
import {
  currentUser,
  shouldAllocate,
  addQuantity,
  optionalGroup,
  shouldSetGroup,
  rememberGroup,
  resolveGroupCode,
  groupCacheKey,
  verifyWeight,
} from "./stockEntryValues";

// Extracted from ./registerStockEntryRoute.ts
import type { Request } from "express";
import { allocateAutomaticPriorityBaleTx } from "../customer-orders/priority-auto-allocation/priorityAutoAllocation";
import { recordAutomaticDailyScansTx } from "../daily-scan/factoryDailyScanPolicy";
import { adjustInventory } from "../../../inventoryHelper";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";
import { writeDaybookEntry } from "../helpers/factoryRecordHelpers";
import { factoryMixBatches, stockItems } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { sumMoney, toMoney } from "../../../lib/money";
import { canonicalStockMovementAdapter } from "./canonicalStockMovementAdapter";
import type { DbTransaction } from "../../../db";
import type { insertStockEntryBalesTx } from "./insertStockEntryBalesTx";
import type { StockEntryRequest } from "./stockEntryRequest";

type DescribedBale = {
  productName: string | null;
  articleCode: string | null;
  referenceNumber: string | null;
  baleCode: string | null;
};

/** "N bales - Product A | Product B": the daybook narration for one stock entry. */
function describeStockEntryBales(bales: DescribedBale[]): string {
  // Build a meaningful description with product names and reference codes
  const productGroups = new Map<string, string[]>();
  for (const bale of bales) {
    const name = bale.productName || bale.articleCode || "Unknown";
    const ref = bale.referenceNumber || bale.baleCode || "";
    let refs = productGroups.get(name);
    if (!refs) {
      refs = [];
      productGroups.set(name, refs);
    }
    if (ref) refs.push(ref);
  }
  const descParts = Array.from(productGroups.keys());
  const stockEntryDesc = `${bales.length} bale${bales.length !== 1 ? "s" : ""} - ${descParts.join(" | ")}`;
  return stockEntryDesc;
}

export async function postStockEntryInventoryTx(
  {
    insertedBales,
    baleAttributionRefs,
    baleProductRefs,
    mixBatch,
    totalWeight,
    now,
    productMap,
    categoryMap,
    automaticMode,
    companyId,
    erpLocationId,
  }: Pick<
    Awaited<ReturnType<typeof insertStockEntryBalesTx>>,
    | "insertedBales"
    | "baleAttributionRefs"
    | "baleProductRefs"
    | "mixBatch"
    | "totalWeight"
    | "now"
    | "productMap"
    | "categoryMap"
    | "automaticMode"
  > &
    Pick<StockEntryRequest, "companyId" | "erpLocationId">,
  tx: DbTransaction,
  req: Request,
  effectiveDateStr: string
) {
  const bales = insertedBales.map((b, idx: number) => {
    const attribution = baleAttributionRefs[idx];
    return {
      ...b,
      _product: baleProductRefs[idx],
      productionPositionId: attribution.productionPositionId,
      productionPositionName: attribution.productionPositionName,
    };
  });

  if (mixBatch) {
    const mixRemaining = toMoney(mixBatch.totalWeightKg).minus(toMoney(mixBatch.usedKg));
    verifyWeight(totalWeight, mixRemaining);

    await tx
      .update(factoryMixBatches)
      .set({ usedKg: sql`${factoryMixBatches.usedKg} + ${totalWeight.toString()}`, updatedAt: now })
      .where(eq(factoryMixBatches.id, mixBatch.id));
  }

  const inventoryAdjMap = await buildStockAdjustmentsTx(tx, companyId, bales, { productMap, categoryMap });

  // A stock entry has no header row of its own — it writes a batch of
  // bales — so the canonical journal keys its evidence on the smallest
  // bale id in the batch. That is unique to this entry, deterministic
  // from the rows written in this transaction, and stable afterwards
  // because bale ids are never reused.
  const canonicalBatchKey = insertedBales.length
    ? String(Math.min(...insertedBales.map((bale: { id: number }) => Number(bale.id))))
    : null;

  // ── One adjustInventory call per unique stock item ──
  for (const [stockItemId, { qty }] of inventoryAdjMap) {
    await adjustInventory(tx, erpLocationId, stockItemId, qty, companyId, 0);

    // Canonical evidence for the stock this entry received, on the same
    // transaction that applied it, at the rate the mirror received (0).
    if (shouldAllocate(canonicalBatchKey, qty)) {
      await postStockMovementTx(
        tx,
        {
          companyId,
          stockItemId,
          kind: "receipt",
          quantity: String(qty),
          unitCost: "0",
          toLocationId: erpLocationId,
          occurredAt: new Date().toISOString(),
          source: {
            sourceType: "factory-stock-entry",
            sourceId: canonicalBatchKey,
            idempotencyKey: `factory-stock-entry:${canonicalBatchKey}:${stockItemId}`,
          },
          allowNegativeStock: true,
        },
        canonicalStockMovementAdapter
      );
    }
  }

  // Stock creation, priority assignment, scan history and totals share
  // one transaction. A printer error can only require a reprint; it cannot
  // leave a partially allocated bale.
  // Bags and toys are verified on production entry, independently of the
  // automatic loading switch or the non-bale Priority exclusion list.
  await recordAutomaticDailyScansTx(
    tx,
    companyId,
    insertedBales.map((bale) => bale.id),
    currentUser(req)
  );

  const autoPriorityAllocations = automaticMode ? await allocateEntryBalesTx(tx, companyId, insertedBales, req) : [];

  // Keep the daybook evidence atomic with inventory receipt and
  // auto-allocation. A failure must roll back the entire Stock Entry,
  // rather than return a retryable 400 after bales already committed.
  await writeStockEntryDaybookTx(tx, companyId, effectiveDateStr, bales);
  return { bales, autoPriorityAllocations };
}

type InsertedEntry = Awaited<ReturnType<typeof insertStockEntryBalesTx>>;
type EntryBale = InsertedEntry["insertedBales"][number] & {
  _product: InsertedEntry["baleProductRefs"][number] | undefined;
  productionPositionId: InsertedEntry["baleAttributionRefs"][number]["productionPositionId"];
  productionPositionName: InsertedEntry["baleAttributionRefs"][number]["productionPositionName"];
};
type EntryCatalog = Pick<InsertedEntry, "productMap" | "categoryMap">;
type EntryProduct = NonNullable<ReturnType<EntryCatalog["productMap"]["get"]>>;

/**
 * Bales received per ERP stock item, accumulated instead of per bale.
 * The ERP mirror of factory bales is quantity only (wave 11): the factory
 * values its bales, so the mirror receives at rate 0.
 */
async function buildStockAdjustmentsTx(
  tx: DbTransaction,
  companyId: number,
  bales: Pick<EntryBale, "productId">[],
  { productMap, categoryMap }: EntryCatalog
) {
  const stockGroupCache = new Map<string, number>();
  const stockItemCache = new Map<string, number>();
  const inventoryAdjMap = new Map<number, { qty: number }>();
  for (const bale of bales) {
    const product = productMap.get(bale.productId as number);
    const itemCode = product && (product.articleCode || product.code);
    if (!product || !itemCode) continue;
    const category = product.categoryId ? categoryMap.get(product.categoryId) : undefined;
    const stockGroupId = category ? await resolveCategoryGroupTx(tx, companyId, category, stockGroupCache) : null;
    let stockItemId = stockItemCache.get(itemCode);
    if (!stockItemId) {
      stockItemId = await resolveEntryStockItemTx(tx, companyId, { itemCode, product, stockGroupId });
      stockItemCache.set(itemCode, stockItemId);
    }
    // Accumulate instead of calling adjustInventory per bale
    addQuantity(inventoryAdjMap, stockItemId);
  }
  return inventoryAdjMap;
}

async function resolveCategoryGroupTx(
  tx: DbTransaction,
  companyId: number,
  category: { id: number; name: string },
  stockGroupCache: Map<string, number>
) {
  const { cacheKey, cached } = groupCacheKey(category.id, category.name, stockGroupCache);
  if (cached) return cached;
  const stockGroupId = await resolveFactoryStockGroup(tx, companyId, category.name, () =>
    resolveGroupCode(category.id, category.name)
  );
  rememberGroup(stockGroupId, stockGroupCache, cacheKey);
  return stockGroupId;
}

/** The ERP stock item of the product's code: the existing one, given its group when it has none, or a new one. */
async function resolveEntryStockItemTx(
  tx: DbTransaction,
  companyId: number,
  { itemCode, product, stockGroupId }: { itemCode: string; product: EntryProduct; stockGroupId: number | null }
) {
  const [existing] = await tx
    .select({ id: stockItems.id, stockGroupId: stockItems.stockGroupId })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), eq(stockItems.code, itemCode)));
  if (existing) {
    if (shouldSetGroup(stockGroupId, existing)) {
      await tx.update(stockItems).set({ stockGroupId }).where(eq(stockItems.id, existing.id));
    }
    return existing.id;
  }
  const [created] = await tx
    .insert(stockItems)
    .values({
      companyId,
      code: itemCode,
      name: product.name as string,
      uom: "BALE",
      active: true,
      ...optionalGroup(stockGroupId),
    })
    .returning({ id: stockItems.id });
  return created.id;
}

async function allocateEntryBalesTx(tx: DbTransaction, companyId: number, bales: { id: number }[], req: Request) {
  const allocations = [];
  for (const bale of bales) {
    const allocation = await allocateAutomaticPriorityBaleTx(tx, {
      companyId,
      baleId: bale.id,
      userId: currentUser(req),
      username: String(req.session.username || req.session.userId || "automatic"),
      source: "stock-entry",
    });
    if (allocation) allocations.push(allocation);
  }
  return allocations;
}

async function writeStockEntryDaybookTx(tx: DbTransaction, companyId: number, today: string, bales: EntryBale[]) {
  const stockEntryDesc = describeStockEntryBales(bales);
  // The daybook shows the entry's selling value: the catalogue production
  // price per bale (not the bales' cost, which is in factory_bales.total_cost).
  const totalBaleValue = sumMoney(bales.map((b) => b._product?.productionPrice)).toNumber();
  const baleMetaJson = JSON.stringify({
    valueBasis: "selling value (production price per bale)",
    bales: bales.map((b) => ({
      id: b.id,
      ref: b.referenceNumber,
      productName: b.productName || b.articleCode || "Unknown",
      weightKg: b.weightKg,
      status: b.status || "IN_STOCK",
      workerId: b.finalizedBy ?? null,
      workerName: b.workerName ?? null,
      productionPositionId: b.productionPositionId ?? null,
      productionPositionName: b.productionPositionName ?? null,
    })),
  });
  await writeDaybookEntry(tx, {
    companyId,
    txDate: today,
    txType: "BALE_STOCK_ENTRY",
    description: stockEntryDesc,
    amountCurrency: totalBaleValue,
    amountUsd: totalBaleValue,
    metaJson: baleMetaJson,
  });
}
