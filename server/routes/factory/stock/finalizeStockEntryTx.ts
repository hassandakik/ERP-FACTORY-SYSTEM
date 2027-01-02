import type { Request } from "express";
import type { DbTransaction } from "../../../db";
import { factoryBaleProductionAttributions } from "@shared/schema";
import { insertStockEntryBalesTx } from "./insertStockEntryBalesTx";
import { postStockEntryInventoryTx } from "./postStockEntryInventoryTx";
import { loadDoubleStickerSelectionTx } from "../../../services/factory/doubleStickerSelection";
import { stickerCopiesForProduct } from "@shared/doubleStickerSelection";
import type { parseStockEntryRequest } from "./parseStockEntryRequest";

type Entry = Extract<Awaited<ReturnType<typeof parseStockEntryRequest>>, { done: false }>;

export async function finalizeStockEntryTx(
  tx: DbTransaction,
  entry: Pick<Entry, "companyId" | "items" | "erpLocationId" | "mixBatchId">,
  req: Request,
  effectiveDateStr: string
) {
  const { companyId, items, erpLocationId, mixBatchId } = entry;
  const stockEntryBales = await insertStockEntryBalesTx(
    { companyId, mixBatchId, items, erpLocationId },
    tx,
    effectiveDateStr
  );
  const {
    automaticMode,
    mixBatch,
    now,
    totalWeight,
    productMap,
    categoryMap,
    baleProductRefs,
    baleAttributionRefs,
    insertedBales,
  } = stockEntryBales;

  // Keep the worker + production-position snapshot atomically attached to
  // every new Stock Entry bale. Null position is intentional for workers
  // with no configured production position and for unassigned bales.
  if (insertedBales.length > 0) {
    await tx.insert(factoryBaleProductionAttributions).values(
      insertedBales.map((bale, idx: number) => {
        const attribution = baleAttributionRefs[idx];
        return {
          companyId,
          baleId: bale.id,
          workerId: attribution.workerId,
          workerNameSnapshot: attribution.workerName,
          productionPositionId: attribution.productionPositionId,
          productionPositionNameSnapshot: attribution.productionPositionName,
          stockEntryDate: effectiveDateStr,
        };
      })
    );
  }

  const stockEntryInventory = await postStockEntryInventoryTx(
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
    },
    tx,
    req,
    effectiveDateStr
  );
  const { bales, autoPriorityAllocations } = stockEntryInventory;

  // Read the saved company rules under the existing stock-entry lock.
  // This is print intent only: no physical labels or inventory rows are duplicated.
  const selection = await loadDoubleStickerSelectionTx(tx, companyId);
  const printBales = bales.map((bale) => ({
    ...bale,
    stickerCopies: bale._product ? stickerCopiesForProduct(selection, bale._product) : (1 as const),
  }));
  return { bales: printBales, totalWeight, autoPriorityAllocations, automaticPriorityModeEnabled: automaticMode };
}
