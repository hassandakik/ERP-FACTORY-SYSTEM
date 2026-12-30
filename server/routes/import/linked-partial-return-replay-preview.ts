/** Private diagnostic. Default disabled, no apply route, no state changes. */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { validateRequest, validatedInput, emptyBody, type RequestSchemas } from "../../lib/validateRequest";
import { privilegedReadRateLimit } from "../../middleware/privilegedEndpointSecurity";
import { logger } from "../../lib/logger";
import { IntercompanyEditError, type EditIdentity } from "../../services/intercompany/tradeSyncLoadTradeTx";
import { qualifyPartialReturnReplay } from "../../services/intercompany/partialReturnReplayQualification";
import { planPartialReturnLedgerAmendment } from "../../services/intercompany/partialReturnLedgerAmendmentPlan";
import { previewPartialReturnReceiptAmendment } from "../../services/intercompany/previewPartialReturnReceiptAmendment";

const positiveId = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.number().int().positive().safe());
const previewInput = {
  params: z.strictObject({ tradeId: positiveId }),
  query: z.strictObject({ receiptId: positiveId, expectedVersion: positiveId }),
  body: emptyBody,
} satisfies RequestSchemas;
function actor(req: Request): EditIdentity {
  const companyId = Number(req.session.currentCompanyId);
  if (!Number.isSafeInteger(companyId) || companyId < 1 || !req.session.userId)
    throw new IntercompanyEditError("IC_EDIT_SESSION", "Choose a company and sign in", 403);
  return {
    initiatingCompanyId: companyId,
    actorUserId: String(req.session.userId),
    actorRole: String(req.session.currentRole || ""),
  };
}
function amendmentReview(result: Awaited<ReturnType<typeof previewPartialReturnReceiptAmendment>>) {
  if (result.accountingMode !== "periodic" || ("amendmentPreflight" in result && !result.amendmentPreflight?.ok))
    return null;
  try {
    const stock = qualifyPartialReturnReplay(result, "periodic");
    const ledger = planPartialReturnLedgerAmendment(result);
    return {
      inventoryDelta: stock.inventoryDelta,
      cogsDelta: stock.cogsDelta,
      retireCount: ledger.supersedeVoucherIds.length,
    };
  } catch {
    return null;
  }
}
async function handlePreview(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  if (process.env.ERP_LINKED_RETURN_REPLAY_PREVIEW_ENABLED !== "1")
    return res.status(404).json({ code: "PREVIEW_UNAVAILABLE" });
  try {
    const input = validatedInput(req, previewInput);
    const identity = actor(req);
    const result = await previewPartialReturnReceiptAmendment(
      { tradeId: input.params.tradeId, ...input.query },
      identity
    );
    logger.info("Linked return replay diagnostic reviewed", {
      event: "linked_return_replay_preview",
      actorUserId: identity.actorUserId,
      companyId: identity.initiatingCompanyId,
      tradeId: result.tradeId,
      receiptId: result.receiptId,
      reviewFingerprint: result.reviewFingerprint,
    });
    return res.json({ ...result, amendmentReview: amendmentReview(result) });
  } catch (error) {
    if (error instanceof IntercompanyEditError)
      return res.status(error.status).json({ code: error.code, message: error.message });
    logger.warn("Linked return replay diagnostic refused", {
      event: "linked_return_replay_preview_refused",
      errorType: error instanceof Error ? error.name : "Unknown",
    });
    return res.status(409).json({ code: "LINKED_RETURN_REPLAY_EVIDENCE_NOT_VERIFIED" });
  }
}
export function registerLinkedPartialReturnReplayPreview(app: Express) {
  app.get(
    "/api/intercompany-container-trading/linked-trades/:tradeId/partial-return-replay-preview",
    requireAuth,
    requireRole("Developer", "Owner"),
    privilegedReadRateLimit,
    validateRequest(previewInput),
    handlePreview
  );
}
