import { getSessionUserId } from "../../../lib/requestContext";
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
import { db, type DbTransaction } from "../../../db";
import { requireAuth } from "../../../auth";
import { writeDaybookEntry } from "../../../services/factory/helpers/factoryRecordHelpers";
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
        const { companyId } = mixBatchCreateRequest;
        const userId = getSessionUserId(req);
        const result = await db.transaction((tx) =>
          createMixTx(tx, mixBatchCreateRequest, {
            today: getClientDate(req),
            userId,
            username: req.session.username || userId,
          })
        );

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

export async function createMixTx(
  tx: DbTransaction,
  mixBatchCreateRequest: Extract<ReturnType<typeof parseMixBatchCreateRequest>, { done: false }>,
  actor: { today: string; userId: string; username: string }
) {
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

  const mixBatch = await insertMixBatchTx(
    { companyId, hasOpeningBatch, openingBatchId, supplierSources, onHandOnly, weightOf, batchDate },
    tx,
    actor
  );
  const { batchCode, mixCost, sourceRecords } = mixBatch;

  const result = await consumeMixBatchSourcesTx(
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
    actor
  );

  const mbToday = actor.today;
  const mbTxDate = batchDate || mbToday;
  await writeDaybookEntry(tx, {
    companyId,
    txDate: mbTxDate,
    txType: "MIX_BATCH_CREATED",
    referenceId: result.id,
    referenceTable: "factory_mix_batches",
    description: `Mix batch created: ${result.batchCode}${result.name ? ` – ${result.name}` : ""} (${toMoney(result.totalWeightKg).toFixed(1)} kg)`,
    amountCurrency: toMoney(result.totalCost).toNumber(),
    amountUsd: toMoney(result.totalCost).toNumber(),
  });
  return result;
}
