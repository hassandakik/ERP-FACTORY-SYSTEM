/**
 * factoryMixBatchRoutes: FactoryMixBatchCreate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { notifyFactoryCommitted } from "../../../lib/factoryLifecycleNotifications";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { writeDaybookEntry } from "../_helpers";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/baleCostBasis";
import { toMoney } from "../../../lib/money";
import { MixRawStockShortageError } from "../../../services/factory/mixRawStockQuantityGuard";
import { handlePostFactoryMixBatchesStep1 } from "./handlePostFactoryMixBatchesStep1";
import { handlePostFactoryMixBatchesStep2 } from "./handlePostFactoryMixBatchesStep2";
import { handlePostFactoryMixBatchesStep3 } from "./handlePostFactoryMixBatchesStep3";
import { validateRequest } from "../../../lib/validateRequest";
import { createMixBatchInput } from "./mixBatchWriteSchemas";

export function registerFactoryMixBatchCreateRoutes(app: Express) {
  app.post(
    "/api/factory/mix-batches",
    requireAuth,
    validateRequest(createMixBatchInput),
    async (req: Request, res: Response) => {
      try {
        const step1Result = handlePostFactoryMixBatchesStep1(req, res);
        if (step1Result.done) return step1Result.value;
        const {
          companyId,
          supplierSources,
          openingBatchId,
          name,
          notes,
          sources,
          batchSources,
          operatorUser,
          batchDate,
          hasOpeningBatch,
          weightOf,
        } = step1Result;

        const result = await db.transaction(async (tx) => {
          const step2Result = await handlePostFactoryMixBatchesStep2(
            { companyId, hasOpeningBatch, openingBatchId, supplierSources, weightOf, batchDate },
            tx,
            req
          );
          const { batchCode, mixCost, sourceRecords } = step2Result;

          return await handlePostFactoryMixBatchesStep3(
            {
              sources,
              companyId,
              weightOf,
              batchSources,
              batchDate,
              name,
              notes,
              operatorUser,
              mixCost,
              sourceRecords,
              batchCode,
            },
            tx,
            req
          );
        });

        const mbToday = getClientDate(req);
        const mbTxDate = batchDate || mbToday;
        await writeDaybookEntry(db, {
          companyId,
          txDate: mbTxDate,
          txType: "MIX_BATCH_CREATED",
          referenceId: result.id,
          referenceTable: "factory_mix_batches",
          description: `Mix batch created: ${result.batchCode}${result.name ? ` – ${result.name}` : ""} (${toMoney(result.totalWeightKg).toFixed(1)} kg)`,
          amountCurrency: toMoney(result.totalCost).toNumber(),
          amountUsd: toMoney(result.totalCost).toNumber(),
        });

        notifyFactoryCommitted({
          eventType: "FACTORY_MIX_BATCH_CREATED",
          companyId,
          entityType: "factory_mix_batch",
          entityId: result.id,
          userId: req.session.userId,
          reference: result.batchCode,
          title: "Factory mix batch created",
        });
        res.json(result);
      } catch (error: unknown) {
        if (error instanceof MixRawStockShortageError) {
          return res.status(error.status).json({ code: error.code, message: error.message });
        }
        if (sendFactoryCostBasisRefusal(res, error)) return;
        logger.error("Error creating mix batch:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
