// Extracted from ./rawStockReverseOffloadRoute.ts to keep that module under the source-size cap.
import type { Request } from "express";
import { getClientDate } from "../../../lib/dateUtils";
import { sessionRetirementActor } from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { validateReverseOffloadRequest } from "./findConsumingMixBatchCodes";
import { getSessionUserId } from "../../../lib/requestContext";
import { reverseOffloadForActor } from "../../../services/factory/raw-stock/createReverseOffload";

export function createReverseOffload(
  {
    companyId,
    containerId,
  }: Pick<
    Extract<Awaited<ReturnType<typeof validateReverseOffloadRequest>>, { done: false }>,
    "companyId" | "containerId"
  >,
  req: Request
) {
  return reverseOffloadForActor(
    { companyId, containerId },
    {
      userId: getSessionUserId(req),
      username: req.session.username || getSessionUserId(req),
      today: getClientDate(req),
    },
    sessionRetirementActor(req)
  );
}
