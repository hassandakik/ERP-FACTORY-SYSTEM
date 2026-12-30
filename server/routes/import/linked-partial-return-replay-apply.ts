/** Private, one-receipt-at-a-time correction; no generic reversing API. */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { requireActionAccess, requirePermission, requireSensitiveAccess } from "../../lib/permissionMiddleware";
import { emptyQuery, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import { privilegedMutationRateLimit, privilegedRequestBudget } from "../../middleware/privilegedEndpointSecurity";
import { logger } from "../../lib/logger";
import { IntercompanyEditError } from "../../services/intercompany/tradeSyncLoadTradeTx";
import { receiptAmendmentEnabledFor } from "../../services/intercompany/receiptAmendmentFeatureGate";
import { applyPartialReturnReceiptAmendment } from "../../services/intercompany/applyPartialReturnReceiptAmendment";
import { safeAmendmentPrecheckCode } from "../../services/intercompany/partialReturnAmendmentRefusal";

const id = z.number().int().positive().safe();
const inputSchema = {
  params: z.strictObject({
    tradeId: z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number)
      .pipe(id),
  }),
  query: emptyQuery,
  body: z.strictObject({
    receiptId: id,
    expectedVersion: id,
    reviewFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    reason: z.string().trim().min(15).max(500),
    confirmed: z.literal(true),
  }),
} satisfies RequestSchemas;

async function handleApply(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  const input = validatedInput(req, inputSchema);
  if (!receiptAmendmentEnabledFor(input.params.tradeId, input.body.receiptId))
    return res.status(404).json({ code: "APPLY_UNAVAILABLE" });
  const companyId = Number(req.session.currentCompanyId);
  if (!Number.isSafeInteger(companyId) || companyId < 1 || !req.session.userId)
    return res.status(403).json({ code: "IC_EDIT_SESSION" });
  try {
    const result = await applyPartialReturnReceiptAmendment(
      { ...input.body, tradeId: input.params.tradeId },
      {
        initiatingCompanyId: companyId,
        actorUserId: String(req.session.userId),
        actorRole: String(req.session.currentRole || ""),
      }
    );
    logger.info("Historical linked receipt amendment committed", {
      event: "linked_return_replay_apply",
      eventId: result.eventId,
      tradeId: result.tradeId,
      receiptId: result.receiptId,
      actorUserId: String(req.session.userId),
      companyId,
    });
    return res.json(result);
  } catch (error) {
    if (error instanceof IntercompanyEditError)
      return res.status(error.status).json({ code: error.code, message: error.message });
    logger.warn(`Historical linked receipt amendment refused (${safeAmendmentPrecheckCode(error)})`, {
      event: "linked_return_replay_apply_refused",
      errorType: error instanceof Error ? error.name : "Unknown",
      tradeId: input.params.tradeId,
      companyId,
    });
    return res.status(409).json({ code: "LINKED_RETURN_REPLAY_APPLY_REFUSED" });
  }
}
export function registerLinkedPartialReturnReplayApply(app: Express) {
  app.post(
    "/api/intercompany-container-trading/linked-trades/:tradeId/partial-return-replay-apply",
    requireAuth,
    requireRole("Developer", "Owner"),
    requirePermission("mod_accounting"),
    requireActionAccess("act_create_voucher"),
    requireActionAccess("act_adjust_stock"),
    requireSensitiveAccess("fld_cost_price"),
    privilegedMutationRateLimit,
    privilegedRequestBudget({ maxBodyBytes: 4096, maxCollectionItems: 10 }),
    validateRequest(inputSchema),
    handleApply
  );
}
