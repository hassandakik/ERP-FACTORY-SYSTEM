// Extracted from ./stockEntryRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { factoryBaleProductionAttributions } from "@shared/schema";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/baleCostBasis";
import { handlePostFactoryStockEntryStep1 } from "./handlePostFactoryStockEntryStep1";
import { handlePostFactoryStockEntryStep2 } from "./handlePostFactoryStockEntryStep2";
import { handlePostFactoryStockEntryStep3 } from "./handlePostFactoryStockEntryStep3";
import { validateRequest } from "../../../lib/validateRequest";
import { stockEntryInput } from "./stockEntryRoutesSchemas";

export function registerFactoryStockEntryRoutesPart1(app: Express) {
  app.post(
    "/api/factory/stock-entry",
    requireAuth,
    validateRequest(stockEntryInput),
    async (req: Request, res: Response) => {
      try {
        const step1Result = await handlePostFactoryStockEntryStep1(req, res);
        if (step1Result.done) return step1Result.value;
        const { companyId, items, erpLocationId, mixBatchId, entryDate } = step1Result;

        // Parse optional backdated entry date; default to the company's business
        // date (wave 18 C: the server's, not the client's) so history is always
        // populated. This date is the production/history date only; finalizedAt
        // records the actual action time.
        let effectiveDateStr: string = await companyBusinessDate(companyId);
        if (entryDate && typeof entryDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
          effectiveDateStr = entryDate;
        }

        const result = await db.transaction(async (tx) => {
          const step2Result = await handlePostFactoryStockEntryStep2(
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
          } = step2Result;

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

          const step3Result = await handlePostFactoryStockEntryStep3(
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
          const { bales, autoPriorityAllocations } = step3Result;

          return { bales, totalWeight, autoPriorityAllocations, automaticPriorityModeEnabled: automaticMode };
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
