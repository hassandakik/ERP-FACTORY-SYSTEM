// Extracted from ./rawStockReverseOffloadRoute.ts to keep that module under the source-size cap.
import type { Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { factoryContainers } from "@shared/schema";
import { db } from "../../../db";
import { parseId } from "../../../lib/parseId";
import { resolveOptionalFinancialOperationKey } from "../../../services/accounting/financialOperationRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import {
  isReversibleStatus,
  REVERSAL_STATUS_MESSAGE,
  findConsumingMixBatchCodes,
  consumingMixBatchMessage,
} from "../../../services/factory/raw-stock/findConsumingMixBatchCodes";

export async function validateReverseOffloadRequest(req: Request, res: Response) {
  // factoryCompanyId is not declared on SessionData; the cast stays until it is.
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const containerId = parseId(req.params.id);

  if (containerId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };

  const [container] = await db
    .select()
    .from(factoryContainers)
    .where(and(eq(factoryContainers.id, containerId), eq(factoryContainers.companyId, companyId)));

  if (!container) return { done: true as const, value: res.status(404).json({ message: "Container not found" }) };
  if (!isReversibleStatus(container.status)) {
    return { done: true as const, value: res.status(400).json({ message: REVERSAL_STATUS_MESSAGE }) };
  }

  // Early, unlocked copy of the consumption guard so the common rejection does
  // not open a transaction. It is repeated on the locked row below, which is
  // the check that actually decides anything.
  const earlyBlockedBy = await findConsumingMixBatchCodes(db, companyId, containerId);
  if (earlyBlockedBy.length > 0) {
    return { done: true as const, value: res.status(400).json({ message: consumingMixBatchMessage(earlyBlockedBy) }) };
  }

  const requestId = resolveOptionalFinancialOperationKey(req);
  return { done: false as const, companyId, containerId, requestId };
}
