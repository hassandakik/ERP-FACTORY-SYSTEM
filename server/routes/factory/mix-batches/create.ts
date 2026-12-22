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
import { writeDaybookEntry } from "../helpers/_helpers";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { toMoney } from "../../../lib/money";
import { MixRawStockShortageError } from "../../../services/factory/mixRawStockQuantityGuard";
import { parseMixBatchCreateRequest } from "./parseMixBatchCreateRequest";
import { insertMixBatchTx } from "./insertMixBatchTx";
import { consumeMixBatchSourcesTx } from "./consumeMixBatchSourcesTx";
import { validateRequest } from "../../../lib/validateRequest";
import { createMixBatchInput } from "./mixBatchWriteSchemas";

export function registerFactoryMixBatchCreateRoutes(app: Express) {
  app.post(
    "/api/factory/mix-batches",
    requireAuth,
    validateRequest(createMixBatchInput),
    async (req: Request, res: Response) => {
      try {
        const mixBatchCreateRequest = parseMixBatchCreateRequest(req, res);
        if (mixBatchCreateRequest.done) return mixBatchCreateRequest.value;
        const {
          companyId,
          supplierSources,
          onHandOnly,
          openingBatchId,
          name,
          notes,
          sources,
          batchSources,
          operatorUser,
          batchDate,
          hasOpeningBatch,
          weightOf,
        } = mixBatchCreateRequest;

        const result = await db.transaction(async (tx) => {
          const mixBatch = await insertMixBatchTx(
            { companyId, hasOpeningBatch, openingBatchId, supplierSources, onHandOnly, weightOf, batchDate },
            tx,
            req
          );
          const { batchCode, mixCost, sourceRecords } = mixBatch;

          return await consumeMixBatchSourcesTx(
            {
              sources,
              onHandOnly,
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
