import { countBalesPerStockItem } from "./countBalesPerStockItem";
import { currentUser, shouldAllocate, verifyWeight } from "./stockEntryValues";
import type { Request } from "express";
import { allocateAutomaticPriorityBaleTx } from "../customer-orders/priority-auto-allocation/priorityAutoAllocation";
import { recordAutomaticDailyScansTx } from "../daily-scan/factoryDailyScanPolicy";
import { adjustInventory } from "../../../inventoryHelper";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";
import { writeDaybookEntry } from "../helpers/factoryRecordHelpers";
import { factoryMixBatches, type factoryBaleProducts } from "@shared/schema";
import { eq, sql } from "drizzle-orm";
import { sumMoney, toMoney } from "../../../lib/money";
import { canonicalStockMovementAdapter } from "./canonicalStockMovementAdapter";
import type { DbTransaction } from "../../../db";
import type { insertStockEntryBalesTx } from "./insertStockEntryBalesTx";
import type { StockEntry } from "./stockEntryTypes";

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
    Pick<StockEntry, "companyId" | "erpLocationId">,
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

  const inventoryAdjMap = await countBalesPerStockItem(tx, companyId, bales, productMap, categoryMap);

  // A stock entry has no header row of its own — it writes a batch of
  // bales — so the canonical journal keys its evidence on the smallest
  // bale id in the batch. That is unique to this entry, deterministic
  // from the rows written in this transaction, and stable afterwards
  // because bale ids are never reused.
  const canonicalBatchKey = insertedBales.length
    ? String(Math.min(...insertedBales.map((bale: { id: number }) => Number(bale.id))))
    : null;

  await receiveStockEntry(tx, { companyId, erpLocationId, canonicalBatchKey, inventoryAdjMap });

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

  const autoPriorityAllocations = [];
  if (automaticMode) {
    for (const bale of insertedBales) {
      function allocationInput() {
        return {
          companyId,
          baleId: bale.id,
          userId: req.session.userId == null ? null : String(req.session.userId),
          username: String(req.session.username || req.session.userId || "automatic"),
          source: "stock-entry" as const,
        };
      }

      const allocation = await allocateAutomaticPriorityBaleTx(tx, allocationInput());
      if (allocation) autoPriorityAllocations.push(allocation);
    }
  }

  // Keep the daybook evidence atomic with inventory receipt and
  // auto-allocation. A failure must roll back the entire Stock Entry,
  // rather than return a retryable 400 after bales already committed.
  await writeStockEntryDaybook(tx, companyId, effectiveDateStr, bales);
  return { bales, autoPriorityAllocations };
}

type Inserted = Awaited<ReturnType<typeof insertStockEntryBalesTx>>;
type Product = typeof factoryBaleProducts.$inferSelect;

async function receiveStockEntry(
  tx: DbTransaction,
  {
    companyId,
    erpLocationId,
    canonicalBatchKey,
    inventoryAdjMap,
  }: {
    companyId: number;
    erpLocationId: number;
    canonicalBatchKey: string | null;
    inventoryAdjMap: Map<number, { qty: number }>;
  }
) {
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
}

type DaybookBale = Inserted["insertedBales"][number] & {
  _product: Product;
  productionPositionId: number | null;
  productionPositionName: string | null;
};

async function writeStockEntryDaybook(tx: DbTransaction, companyId: number, txDate: string, bales: DaybookBale[]) {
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
    txDate,
    txType: "BALE_STOCK_ENTRY",
    description: stockEntryDesc,
    amountCurrency: totalBaleValue,
    amountUsd: totalBaleValue,
    metaJson: baleMetaJson,
  });
}
