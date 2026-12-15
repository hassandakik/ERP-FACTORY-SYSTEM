// Extracted from ./registerStockEntryRoute.ts
import type { Request } from "express";
import { allocateAutomaticPriorityBaleTx } from "../customer-orders/priority-auto-allocation/priorityAutoAllocation";
import { recordAutomaticDailyScansTx } from "../daily-scan/factoryDailyScanPolicy";
import { adjustInventory } from "../../../inventoryHelper";
import { postStockMovementTx } from "../../../services/inventory/stockMovementIntegrityService";
import { writeDaybookEntry } from "../helpers/_helpers";
import { factoryMixBatches, stockGroups, stockItems } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import { sumMoney, toMoney } from "../../../lib/money";
import { canonicalStockMovementAdapter } from "./canonicalStockMovementAdapter";
import type { DbTransaction } from "../../../db";
import type { insertStockEntryBalesTx } from "./insertStockEntryBalesTx";
import type { parseStockEntryRequest } from "./parseStockEntryRequest";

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
    mixBatchId,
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
    Pick<
      Extract<Awaited<ReturnType<typeof parseStockEntryRequest>>, { done: false }>,
      "mixBatchId" | "companyId" | "erpLocationId"
    >,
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
    if (totalWeight.gt(mixRemaining.plus(0.001))) {
      throw new Error(
        `Not enough mix batch remaining. Need ${totalWeight.toFixed(3)} kg but only ${mixRemaining.toFixed(3)} kg available`
      );
    }

    await tx
      .update(factoryMixBatches)
      .set({ usedKg: sql`${factoryMixBatches.usedKg} + ${totalWeight.toString()}`, updatedAt: now })
      .where(eq(factoryMixBatches.id, mixBatchId));
  }

  const stockGroupCache = new Map<string, number>();
  const stockItemCache = new Map<string, number>();
  // Accumulate inventory adjustments per stockItemId instead of per bale.
  // The ERP mirror of factory bales is quantity only (wave 11): the factory
  // values its bales, so the mirror receives at rate 0.
  const inventoryAdjMap = new Map<number, { qty: number }>();

  for (const bale of bales) {
    const factoryProduct = productMap.get(bale.productId as number);
    if (!factoryProduct) continue;

    const itemCode: string = factoryProduct.articleCode || factoryProduct.code;
    if (!itemCode) continue;

    let stockGroupId: number | null = null;
    if (factoryProduct.categoryId) {
      const cat = categoryMap.get(factoryProduct.categoryId);
      if (cat) {
        const catName = cat.name as string;
        const catId = cat.id as number;
        const cacheKey = String(catId || catName);
        const cached = stockGroupCache.get(cacheKey);
        if (cached) {
          stockGroupId = cached;
        } else {
          const [existingGroup] = await tx
            .select({ id: stockGroups.id })
            .from(stockGroups)
            .where(and(eq(stockGroups.companyId, companyId), eq(stockGroups.name, catName)));

          if (existingGroup) {
            stockGroupId = existingGroup.id;
          } else {
            const groupCode = catId
              ? `FCAT-${catId}`
              : "F-" +
                catName
                  .replace(/[^A-Z0-9]/gi, "")
                  .substring(0, 10)
                  .toUpperCase();
            const [created] = await tx
              .insert(stockGroups)
              .values({ companyId, name: catName, code: groupCode })
              .onConflictDoNothing()
              .returning({ id: stockGroups.id });
            if (created) {
              stockGroupId = created.id;
            } else {
              const [byCode] = await tx
                .select({ id: stockGroups.id })
                .from(stockGroups)
                .where(and(eq(stockGroups.companyId, companyId), eq(stockGroups.code, groupCode)));
              stockGroupId = byCode?.id;
            }
          }
          if (stockGroupId) stockGroupCache.set(cacheKey, stockGroupId);
        }
      }
    }

    let erpStockItemId: number | undefined = stockItemCache.get(itemCode);

    if (!erpStockItemId) {
      const [existing] = await tx
        .select({ id: stockItems.id, stockGroupId: stockItems.stockGroupId })
        .from(stockItems)
        .where(and(eq(stockItems.companyId, companyId), eq(stockItems.code, itemCode)));

      if (existing) {
        erpStockItemId = existing.id;
        if (stockGroupId && !existing.stockGroupId) {
          await tx.update(stockItems).set({ stockGroupId }).where(eq(stockItems.id, existing.id));
        }
      } else {
        const [created] = await tx
          .insert(stockItems)
          .values({
            companyId,
            code: itemCode,
            name: factoryProduct.name as string,
            uom: "BALE",
            active: true,
            ...(stockGroupId ? { stockGroupId } : {}),
          })
          .returning({ id: stockItems.id });
        erpStockItemId = created.id;
      }
      stockItemCache.set(itemCode, erpStockItemId);
    }

    // Accumulate instead of calling adjustInventory per bale
    const prev = inventoryAdjMap.get(erpStockItemId) ?? { qty: 0 };
    inventoryAdjMap.set(erpStockItemId, { qty: prev.qty + 1 });
  }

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
    if (canonicalBatchKey && qty > 0) {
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
    req.session.userId == null ? null : String(req.session.userId)
  );

  const autoPriorityAllocations = [];
  if (automaticMode) {
    for (const bale of insertedBales) {
      const allocation = await allocateAutomaticPriorityBaleTx(tx, {
        companyId,
        baleId: bale.id,
        userId: req.session.userId == null ? null : String(req.session.userId),
        username: String(req.session.username || req.session.userId || "automatic"),
        source: "stock-entry",
      });
      if (allocation) autoPriorityAllocations.push(allocation);
    }
  }

  // Keep the daybook evidence atomic with inventory receipt and
  // auto-allocation. A failure must roll back the entire Stock Entry,
  // rather than return a retryable 400 after bales already committed.
  const today = effectiveDateStr;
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
  return { bales, autoPriorityAllocations };
}
