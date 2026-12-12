/**
 * factoryMixBatchRoutes: FactoryMixBatchUpdate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { updateMixBatchInput } from "./mixBatchWriteSchemas";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { MixEditRequestError } from "../../../services/factory/mixBatchEditRequest";
import { CompletedMixBatchSourceEditError, prepareMixBatchUpdate } from "./prepareMixBatchUpdate";
import { applyMixBatchUpdateTx } from "./applyMixBatchUpdateTx";

export function registerFactoryMixBatchUpdateRoutes(app: Express) {
  app.patch(
    "/api/factory/mix-batches/:id",
    requireAuth,
    validateRequest(updateMixBatchInput),
    async (req: Request, res: Response) => {
      try {
        const mixBatchUpdate = await prepareMixBatchUpdate(req, res);
        if (mixBatchUpdate.done) return mixBatchUpdate.value;
        const { ZERO, batchDate, companyId, id, name, notes, reason, sourceInputs, weightOf } = mixBatchUpdate;
        const { result } = await applyMixBatchUpdateTx(
          { ZERO, batchDate, companyId, id, name, notes, reason, sourceInputs, weightOf },
          req
        );
        sendMixBatchUpdateResult({ result }, res);
      } catch (error: unknown) {
        if (error instanceof MixEditRequestError) {
          return res.status(error.status).json({ code: error.code, message: error.message });
        }
        if (error instanceof CompletedMixBatchSourceEditError) {
          return res.status(409).json({ code: error.code, message: error.message });
        }
        if (sendFactoryCostBasisRefusal(res, error)) return;
        logger.error("Error updating mix batch:", { error: error });
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );
}

function sendMixBatchUpdateResult(
  { result }: Pick<Awaited<ReturnType<typeof applyMixBatchUpdateTx>>, "result">,
  res: Response
) {
  res.json(result);
  return {};
}
