// Extracted from ./registerOffloadDiagnosticsRoutes.ts
import { VoucherCorrectionError } from "../../services/accounting/voucherCorrectionHelpers";
import type { Express } from "express";
import { logger } from "../../lib/logger";
import { LinkedReceiptCorrectionBlocked } from "../../services/intercompany/LinkedReceiptCorrectionBlocked";
import { StockMovementValidationError } from "../../services/inventory/stockMovementIntegrityService";
import { sendLinkedReceiptCorrection, sendManagementCostCorrection } from "./offloadToggleCorrectionHandlers";
import { IntercompanyEditError } from "../../services/intercompany/tradeSync";
import { executeOffloadToggle } from "../../services/debug/executeOffloadToggle";
import { requireAuth, requireRole } from "../../auth";
import { assertActiveCompanyAccess, sendCompanyAccessError } from "../../security/companyAccessBoundary";
import {
  financialOperationErrorStatus,
  financialOperationRequestPayload,
  resolveOptionalFinancialOperationKey,
} from "../../services/accounting/financialOperationRequest";
import {
  DurableFinancialOperationError,
  financialOperationFingerprint,
  withDurableFinancialOperation,
} from "../../services/accounting/durableFinancialOperation";
import {
  applyOffloadOptionalToggleTx,
  OffloadOptionalToggleError,
  type OffloadOptionalToggleOutcome,
} from "../../services/containers/offloadOptionalToggle";
import { requestedOptionalState } from "./registerOffloadRepairAndListRoutes";
import { z } from "zod";
import { emptyQuery, stringIdParams, validateRequest, type RequestSchemas } from "../../lib/validateRequest";

// client/src/pages/offload-detail/OffloadDetail.tsx sends { optional }; accountingRequestIdentity
// adds clientRequestId, the durable replay key. requestedOptionalState reads a
// boolean or "true"/"false" and treats anything else as a plain toggle.
const toggleOptionalInput = {
  params: stringIdParams,
  query: emptyQuery,
  body: z.strictObject({
    optional: z.union([z.boolean(), z.string()]).nullable().optional(),
    clientRequestId: z.string().optional(),
    managementCostCorrection: z
      .strictObject({
        voucherId: z.number().int().positive(),
        newAmount: z.string(),
        expectedRevision: z.number().int().nonnegative(),
        reason: z.string().trim().min(3).max(1000),
        allocations: z
          .array(
            z.strictObject({
              stockItemId: z.number().int().positive(),
              locationId: z.number().int().positive(),
              quantity: z.string(),
            })
          )
          .max(10000),
      })
      .optional(),
    linkedReceipt: z
      .strictObject({
        action: z.enum(["suspend", "restore", "correct-date", "reverse"]),
        confirmedErroneousCharges: z.literal(true).optional(),
        expectedVersion: z.number().int().min(1).max(1_000_000),
        expectedPostingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        postingDate: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        reason: z.string().trim().min(3).max(1000),
      })
      .optional(),
  }),
} satisfies RequestSchemas;

export function registerOffloadOptionalToggle(app: Express) {
  // Toggle offload optional status — suspends/unsuspends inventory + vouchers without reversing permanently.
  //
  // The effect set lives in applyOffloadOptionalToggleTx so the target state, the
  // row locks, and the replay decision are one transaction-owned unit: a retry or
  // a second simultaneous request cannot remove or restore the offloaded stock a
  // second time. A caller that supplies X-Idempotency-Key/clientRequestId also
  // gets the durable financial-operation replay, so an identical retransmission
  // returns the recorded outcome instead of running again.
  app.post(
    "/api/offloads/:id/toggle-optional",
    requireAuth,
    requireRole("Admin", "Developer", "Owner"),
    validateRequest(toggleOptionalInput),
    async (req, res) => {
      try {
        const access = await assertActiveCompanyAccess(req);
        const offloadId = parseOffloadId(req.params.id);
        if (!Number.isSafeInteger(offloadId)) return res.status(400).json({ message: "Invalid offload ID" });

        if (req.body.managementCostCorrection) return await sendManagementCostCorrection(req, res, access, offloadId);
        const requestId = resolveOptionalFinancialOperationKey(req);
        if (offloadId < 0) return await sendLinkedReceiptCorrection(req, res, access, offloadId, requestId);
        if (req.body.linkedReceipt) return res.status(422).json({ message: "Not a linked receipt" });
        const toggleInput = {
          companyId: access.activeCompanyId,
          offloadId,
          requestedOptional: requestedOptionalState(req.body),
          requestId,
          actorUserId: req.session.userId ?? null,
          actorUsername: req.session.username ?? null,
        };

        if (requestId) {
          const operation = await withDurableFinancialOperation<OffloadOptionalToggleOutcome>(
            {
              companyId: Number(access.activeCompanyId),
              operationName: "container.offload-optional-toggle",
              idempotencyKey: requestId,
              requestFingerprint: financialOperationFingerprint({
                method: req.method,
                path: req.path,
                companyId: Number(access.activeCompanyId),
                body: financialOperationRequestPayload(req.body),
              }),
            },
            async (tx) => ({ value: await applyOffloadOptionalToggleTx(tx, toggleInput) })
          );
          return res.json({
            optional: operation.value.optional,
            replayed: operation.replayed || operation.value.replayed,
            message: operation.value.message,
          });
        }

        const outcome = await executeOffloadToggle(toggleInput);
        res.json({ optional: outcome.optional, replayed: outcome.replayed, message: outcome.message });
      } catch (error: unknown) {
        return respondToToggleError(req, res, error);
      }
    }
  );
}

function respondToToggleError(req: import("express").Request, res: import("express").Response, error: unknown) {
  if (
    Number(req.params.id) < 0 &&
    (error instanceof LinkedReceiptCorrectionBlocked ||
      (error instanceof StockMovementValidationError && error.code === "STOCK_MOVEMENT_INSUFFICIENT_QUANTITY"))
  ) {
    return res.status(409).json({ message: error.message, code: error.code });
  }
  if (error instanceof VoucherCorrectionError) {
    return res.status(error.statusCode).json({ message: error.message, code: error.code });
  }
  if (error instanceof IntercompanyEditError) {
    return res.status(error.status).json({ message: error.message, code: error.code });
  }
  if (error instanceof OffloadOptionalToggleError) {
    return res.status(error.status).json({ message: error.message, code: error.code });
  }
  if (error instanceof DurableFinancialOperationError) {
    return res.status(financialOperationErrorStatus(error)).json({ message: error.message, code: error.code });
  }
  logger.error("Error toggling offload optional:", { error: error });
  return sendCompanyAccessError(res, error);
}
function parseOffloadId(id: string) {
  return /^-?[1-9]\d*$/.test(id) ? Number(id) : NaN;
}
