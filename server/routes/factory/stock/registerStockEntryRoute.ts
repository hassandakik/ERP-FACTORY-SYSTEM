// Extracted from ./stockEntryRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { parseStockEntryRequest, StockEntryRefusal } from "./parseStockEntryRequest";
import { validateRequest } from "../../../lib/validateRequest";
import { stockEntryInput } from "./stockEntryRoutesSchemas";

import { db, type DbTransaction } from "../../../db";
import { factoryBaleProductionAttributions } from "@shared/schema";
import { stickerCopiesForProduct } from "@shared/doubleStickerSelection";
import { loadDoubleStickerSelectionTx } from "../../../services/factory/doubleStickerSelection";
import type { StockEntry } from "../../../services/factory/stock-entry/stockEntryTypes";
import { insertStockEntryBalesTx } from "./insertStockEntryBalesTx";
import { postStockEntryInventoryTx } from "./postStockEntryInventoryTx";
import { registerPendingBaleRoutes } from "./pendingBaleRoutes";

export function registerStockEntryRoute(app: Express) {
  registerPendingBaleRoutes(app, finalizeStockEntryTx);
  app.post(
    "/api/factory/stock-entry",
    requireAuth,
    validateRequest(stockEntryInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        const stockEntry = await parseStockEntryRequest(req, companyId);
        const { entryDate } = stockEntry;

        // Parse optional backdated entry date; default to the company's business
        // date (wave 18 C: the server's, not the client's) so history is always
        // populated. This date is the production/history date only; finalizedAt
        // records the actual action time.
        let effectiveDateStr: string = await companyBusinessDate(companyId);
        if (entryDate && typeof entryDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
          effectiveDateStr = entryDate;
        }

        const result = await db.transaction((tx) => finalizeStockEntryTx(tx, stockEntry, req, effectiveDateStr));

        res.json({
          bales: result.bales,
          totalWeight: result.totalWeight.toNumber(),
          automaticPriorityModeEnabled: result.automaticPriorityModeEnabled,
          autoPriorityAllocations: result.autoPriorityAllocations,
          autoPrioritySummary: {
            allocated: result.autoPriorityAllocations.length,
            leftInStock: result.bales.length - result.autoPriorityAllocations.length,
          },
        });
      } catch (error: unknown) {
        if (error instanceof StockEntryRefusal) return res.status(error.statusCode).json({ message: error.message });
        if (sendFactoryCostBasisRefusal(res, error)) return;
        logger.error("Error in stock entry:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}

async function finalizeStockEntryTx(tx: DbTransaction, entry: StockEntry, req: Request, effectiveDateStr: string) {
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
