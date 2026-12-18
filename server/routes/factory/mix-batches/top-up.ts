/**
 * factoryMixBatchRoutes: FactoryMixBatchTopUp endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { logAudit } from "../../helpers/auditHelpers";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { topUpMixBatchInput } from "./mixBatchWriteSchemas";
import { writeDaybookEntry } from "../helpers/_helpers";
import { factoryMixBatches, factoryMixBatchSources } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import {
  MixCostAccumulator,
  sendFactoryCostBasisRefusal,
} from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { recordFactoryStockValueEventTx } from "../../../services/factory/factoryStockValueEvents";
import { toMoney } from "../../../lib/money";
import { MixRawStockShortageError } from "../../../services/factory/mixRawStockQuantityGuard";
import { MixLifecycleRefusal, requireMixLifecycleAvailable } from "../../../services/factory/mixLifecycle";
import { topUpMixBatchStep1, type TopUpSourceRecord } from "./top-upSteps";
import { topUpBatchSourcesTx, topUpContainerSourcesTx, topUpSupplierSourcesTx } from "./top-upSources";
import { getSessionUserId } from "../../../lib/requestContext";

export function registerFactoryMixBatchTopUpRoutes(app: Express) {
  // Top-up an existing mix batch with additional sources
  app.post(
    "/api/factory/mix-batches/:id/top-up",
    requireAuth,
    validateRequest(topUpMixBatchInput),
    async (req: Request, res: Response) => {
      try {
        const step1 = await topUpMixBatchStep1(req, res);
        if (step1.done) return step1.value;
        const { companyId, id, supplierSources, sources, batchSources, txDate, weightOf, batchBeforeTopup } = step1;

        const result = await db.transaction(async (tx) => {
          const [batch] = await tx
            .select()
            .from(factoryMixBatches)
            .where(and(eq(factoryMixBatches.id, id), eq(factoryMixBatches.companyId, companyId)))
            .for("update");

          if (!batch) throw new Error("Batch not found");
          // Never silently reopen a completed, closed or deleted historical mix.
          requireMixLifecycleAvailable(batch);

          const existingTotalKg = toMoney(batch.totalWeightKg);
          const existingTotalCost = toMoney(batch.totalCost);
          // Wave 11: every source at its USD rate (services/factory/baleCostBasis.ts).
          const mixCost = new MixCostAccumulator();
          const sourceRecords: TopUpSourceRecord[] = [];

          await topUpSupplierSourcesTx(
            tx,
            req,
            { companyId, supplierSources, txDate, weightOf },
            mixCost,
            sourceRecords
          );

          await topUpContainerSourcesTx(tx, { companyId, sources, weightOf }, mixCost, sourceRecords);

          await topUpBatchSourcesTx(tx, { companyId, batchSources, weightOf }, mixCost, sourceRecords);

          // A batch already recorded unvalued (weight with no cost) stays unvalued.
          const settled = await mixCost.settle(tx, companyId, txDate || getClientDate(req), {
            weight: existingTotalKg,
            cost: existingTotalCost,
            unvalued: existingTotalKg.gt(0) && !toMoney(batch.costPerKg).gt(0),
          });

          const [updated] = await tx
            .update(factoryMixBatches)
            .set({
              totalWeightKg: settled.totalWeight.toDecimalPlaces(6).toFixed(6),
              totalCost: settled.totalCost.toFixed(7),
              costPerKg: settled.costPerKg.toFixed(7),
              status: "ACTIVE",
              updatedAt: new Date(),
            })
            .where(eq(factoryMixBatches.id, id))
            .returning();
          for (const sr of sourceRecords) {
            const resolveSourceId = () => sr.supplierId || sr.containerId || sr.sourceBatchId || null;
            await tx.insert(factoryMixBatchSources).values({
              mixBatchId: id,
              containerId: sr.containerId || null,
              supplierId: sr.supplierId || null,
              sourceBatchId: sr.sourceBatchId || null,
              sourceType: sr.supplierAdvance ? "SUPPLIER_ADVANCE" : isAdjustmentBacked(sr),
              sourceId: resolveSourceId(),
              weightKg: sr.weightKg,
              quantityKg: sr.weightKg,
              costPerKg: sr.costPerKg,
              totalCost: sr.totalCost,
              notes: sr.adjustmentBacked
                ? "Receipt-row overdraw covered by an existing supplier ADD adjustment; see supplier adjustment ledger."
                : null,
              inventorySupplierId: sr.sourceBatchId != null ? null : (sr.supplierId ?? null),
            });
          }

          await recordFactoryStockValueEventTx(tx, {
            companyId,
            kind: "MATERIAL_PRICE",
            amount: mixCost.materialPriceDelta,
            sourceType: "factory-mix-batch-top-up",
            sourceId: id,
          });
          const toppedUp = updated;
          const buildLogAuditInput = (): Parameters<typeof logAudit>[0] => ({
              userId: getSessionUserId(req),
              username: req.session.username || getSessionUserId(req),
              companyId,
              action: "update",
              tableName: "factory_mix_batches",
              recordId: toppedUp.id,
              recordIdentifier: toppedUp.batchCode + (toppedUp.name ? ` – ${toppedUp.name}` : ""),
              changes: {
                totalWeightKg: {
                  old: toMoney(batchBeforeTopup?.totalWeightKg).toFixed(3),
                  new: toMoney(toppedUp.totalWeightKg).toFixed(3),
                },
                totalCost: {
                  old: toMoney(batchBeforeTopup?.totalCost).toFixed(2),
                  new: toMoney(toppedUp.totalCost).toFixed(2),
                },
              },
            });
          await logAudit(
            buildLogAuditInput(),
            tx
          );

          return toppedUp;
        });

        const tuTxDate = txDate || getClientDate(req);
        await writeDaybookEntry(db, {
          companyId,
          txDate: tuTxDate,
          txType: "MIX_BATCH_TOPUP",
          referenceId: result.id,
          referenceTable: "factory_mix_batches",
          description: `Mix batch top-up: ${result.batchCode}${result.name ? ` – ${result.name}` : ""}`,
          amountCurrency: toMoney(result.totalCost).toNumber(),
          amountUsd: toMoney(result.totalCost).toNumber(),
        });

        res.json(result);
      } catch (error: unknown) {
        if (error instanceof MixRawStockShortageError) {
          return res.status(error.status).json({ code: error.code, message: error.message });
        }
        if (error instanceof MixLifecycleRefusal) {
          return res.status(error.statusCode).json({ code: error.code, message: error.message });
        }
        if (sendFactoryCostBasisRefusal(res, error)) return;
        logger.error("Error topping up mix batch:", { error: error });
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}

function isAdjustmentBacked(sr: TopUpSourceRecord) {
  return sr.adjustmentBacked
    ? "SUPPLIER_ADJUSTMENT_BACKED"
    : sr.sourceBatchId
      ? "BATCH"
      : sr.supplierId
        ? sr.containerId
          ? "SUPPLIER_FIFO"
          : "SUPPLIER"
        : "CONTAINER_DIRECT";
}
