/**
 * factoryMixBatchRoutes: FactoryMixBatchUpdate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { updateMixBatchInput } from "./mixBatchWriteSchemas";
import { sendFactoryCostBasisRefusal } from "../../../services/factory/bale-cost-basis/baleCostBasis";
import { MixEditRequestError } from "../../../services/factory/mixBatchEditRequest";
import { prepareMixBatchUpdate } from "./prepareMixBatchUpdate";
import { CompletedMixBatchSourceEditError } from "../../../services/factory/mix-batches/prepareMixBatchUpdate";
import { applyMixBatchUpdateTx } from "./applyMixBatchUpdateTx";
import { knownError, knownErrorReply } from "../../../lib/knownErrorReply";

const replyToKnownError = knownErrorReply([
  knownError(MixEditRequestError),
  knownError(CompletedMixBatchSourceEditError, { status: 409 }),
]);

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
        if (replyToKnownError(res, error)) return;
        if (sendFactoryCostBasisRefusal(res, error)) return;
        logger.error("Error updating mix batch:", { error: error });
        sendHttpError(res, error);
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
