import { getSessionUserId } from "../../../lib/requestContext";
import { notifyFactoryCommitted } from "../../../lib/factoryLifecycleNotifications";
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { MixRawStockShortageError } from "../../../services/factory/mixRawStockQuantityGuard";
import { parseMixBatchCreateRequest } from "./parseMixBatchCreateRequest";
import { validateRequest } from "../../../lib/validateRequest";
import { createMixBatchInput } from "./mixBatchWriteSchemas";
import { createMixTx } from "../../../services/factory/mix-batches/createMixBatch";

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
