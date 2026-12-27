/**
 * factoryMixBatchRoutes: FactoryMixBatchFinalizeDelete endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { notifyFactoryCommitted } from "../../../lib/factoryLifecycleNotifications";
import type { Express, Request, Response } from "express";
import { logAudit } from "../../../services/helpers/auditHelpers";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { parseId } from "../../../lib/parseId";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { finalizeMixBatchInput } from "./mixBatchWriteSchemas";
import { factoryMixBatches } from "@shared/schema";
import { eq, and, isNull } from "drizzle-orm";
import { withFactoryValuationEventTx } from "../../../services/factory/factoryStockValueEvents";
import { MixLifecycleRefusal, requireMixFinalizeDecision } from "../../../services/factory/mixLifecycle";
import { registerMixBatchDeleteRoute } from "./registerMixBatchDeleteRoute";
import { getSessionUserId } from "../../../lib/requestContext";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

export function registerFactoryMixBatchFinalizeDeleteRoutes(app: Express) {
  // ── Finalize a mix batch (mark as fully consumed/completed) ──
  app.post(
    "/api/factory/mix-batches/:id/finalize",
    requireAuth,
    validateRequest(finalizeMixBatchInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = resolveActiveCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);

        const id = parseId(req.params.id);

        if (id === null) return res.status(400).json({ message: "Invalid id" });

        // Re-read under the same transaction lock used for finalization.
        // Never convert a stale remainder into unreviewed waste.
        const updated = await db.transaction(async (tx) => {
          const [batch] = await tx
            .select()
            .from(factoryMixBatches)
            .where(
              and(
                eq(factoryMixBatches.id, id),
                eq(factoryMixBatches.companyId, companyId),
                isNull(factoryMixBatches.deletedAt)
              )
            )
            .for("update");
          if (!batch) throw new MixLifecycleRefusal("Mix batch is missing or deleted.", 404);
          const { remainingKg, wasteReason } = requireMixFinalizeDecision(batch, req.body);
          return withFactoryValuationEventTx(
            tx,
            companyId,
            "WASTE",
            { sourceType: "factory-mix-batch-finalize", sourceId: id },
            async () => {
              const [record] = await tx
                .update(factoryMixBatches)
                .set({
                  usedKg: batch.totalWeightKg,
                  status: "COMPLETED",
                  updatedAt: new Date(),
                })
                .where(
                  and(
                    eq(factoryMixBatches.id, id),
                    eq(factoryMixBatches.companyId, companyId),
                    isNull(factoryMixBatches.deletedAt)
                  )
                )
                .returning();
              if (!record) throw new MixLifecycleRefusal("Finalization state changed; review and retry.");
              await logAudit(
                {
                  userId: getSessionUserId(req),
                  username: req.session.username || getSessionUserId(req),
                  companyId,
                  action: "update",
                  tableName: "factory_mix_batches",
                  recordId: id,
                  recordIdentifier: batch.batchCode,
                  changes: {
                    status: { old: batch.status, new: "COMPLETED" },
                    usedKg: { old: batch.usedKg, new: batch.totalWeightKg },
                    confirmedWasteKg: { old: null, new: remainingKg.toFixed(3) },
                    wasteReason: { old: null, new: wasteReason },
                  },
                },
                tx
              );
              return record;
            }
          );
        });
        notifyFactoryCommitted({
          eventType: "FACTORY_MIX_BATCH_COMPLETED",
          companyId,
          entityType: "factory_mix_batch",
          entityId: updated.id,
          userId: req.session.userId,
          reference: updated.batchCode,
          title: "Factory mix batch completed",
        });
        res.json(updated);
      } catch (error: unknown) {
        if (error instanceof MixLifecycleRefusal) {
          return res.status(error.statusCode).json({ code: error.code, message: error.message });
        }
        logger.error("Error finalizing mix batch:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  registerMixBatchDeleteRoute(app);
}
