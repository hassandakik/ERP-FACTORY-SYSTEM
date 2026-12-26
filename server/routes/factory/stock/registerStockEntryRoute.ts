// Extracted from ./stockEntryRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { factoryBaleProductionAttributions } from "@shared/schema";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { parseStockEntryRequest } from "./parseStockEntryRequest";
import { insertStockEntryBalesTx } from "./insertStockEntryBalesTx";
import { postStockEntryInventoryTx } from "./postStockEntryInventoryTx";
import { validateRequest } from "../../../lib/validateRequest";
import { stockEntryInput } from "./stockEntryRoutesSchemas";
import { loadDoubleStickerSelectionTx } from "../../../services/factory/doubleStickerSelection";
import { stickerCopiesForProduct } from "@shared/doubleStickerSelection";

export function registerStockEntryRoute(app: Express) {
  app.post(
    "/api/factory/stock-entry",
    requireAuth,
    validateRequest(stockEntryInput),
    async (req: Request, res: Response) => {
      try {
        const stockEntryRequest = await parseStockEntryRequest(req, res);
        if (stockEntryRequest.done) return stockEntryRequest.value;
        const { companyId, items, erpLocationId, mixBatchId, entryDate } = stockEntryRequest;

        // Parse optional backdated entry date; default to the company's business
        // date (wave 18 C: the server's, not the client's) so history is always
        // populated. This date is the production/history date only; finalizedAt
        // records the actual action time.
        let effectiveDateStr: string = await companyBusinessDate(companyId);
        if (entryDate && typeof entryDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
          effectiveDateStr = entryDate;
        }

        const result = await db.transaction(async (tx) => {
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
        });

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
        if (sendFactoryCostBasisRefusal(res, error)) return;
        logger.error("Error in stock entry:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
