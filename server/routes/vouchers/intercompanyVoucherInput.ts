/**
 * Canonical Payment/Receipt interception for configured intercompany accounts.
 * This runs BEFORE both the central posting route and the legacy fallback.
 * Only a verified Properties-only receipt may pass through for a recognized pair.
 * All matched payments use confirmMirroredPayment's existing atomic, audited,
 * idempotent two-company journal (never post the ordinary voucher first).
 */
import type { Request } from "express";
import {
  DUPLICATE_TRANSFER_REFERENCE,
  isDuplicateTransferReference,
} from "../../services/intercompany/transferReferenceConflict";
import { z } from "zod";
import { closedPeriodErrorResponse } from "../../lib/closedPeriodError";
import type { HttpErrorResponse } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { IntercompanyEditError } from "../../services/intercompany/tradeSync";
import { NormalVoucherMirrorError } from "../../services/intercompany/normalVoucherMatching";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { sendHttpError } from "../../lib/httpHandlers";

const cash = z.object({ type: z.enum(["bank", "cash"]), id: z.number().int().positive() }).strict();
const allocation = z
  .object({
    tradeId: z.number().int().positive(),
    expectedVersion: z.number().int().positive(),
    amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
  })
  .strict();
const mirror = z
  .object({
    counterpartCashAccount: cash,
    transferReference: z.string().trim().min(5).max(180),
    confirmationEvidence: z.string().trim().min(8).max(2000),
    reason: z.string().trim().min(3).max(1000),
    confirmedBoth: z.literal(true),
    allocations: z.array(allocation).max(200).default([]),
  })
  .strict();

const ordinary = z
  .object({
    voucherType: z.enum(["Payment", "Receipt"]),
    paymentAccountType: z.string().min(1),
    paymentAccountId: z.number().int().positive(),
    entries: z
      .array(
        z
          .object({
            accountType: z.string().min(1),
            accountId: z.number().int().positive(),
            amount: z.union([z.string(), z.number()]).optional(),
          })
          .passthrough()
      )
      .min(1),
  })
  .passthrough();

export function fail(res: HttpErrorResponse, error: unknown) {
  if (error instanceof NormalVoucherMirrorError || error instanceof IntercompanyEditError) {
    return res.status(error.status).json({ code: error.code, message: error.message });
  }
  // A closed accounting period is a definite refusal, not an internal failure.
  // With its code, the browser lets the request identity go, so the same entry
  // can be posted once the period is reopened instead of replaying this answer.
  const closedPeriod = closedPeriodErrorResponse(error);
  if (closedPeriod) return res.status(closedPeriod.status).json(closedPeriod.body);
  if (error instanceof z.ZodError) {
    return res.status(422).json({
      code: "IC_VOUCHER_INPUT",
      message: error.issues.map((issue) => issue.message).join("; "),
    });
  }
  if (isDuplicateTransferReference(error)) return res.status(409).json(DUPLICATE_TRANSFER_REFERENCE);
  logger.error("Normal voucher paired intercompany posting failed without writing either voucher", { error });
  return sendHttpError(res, error, {
    code: "IC_VOUCHER_INTERNAL",
    message: "The paired voucher could not be posted. No partial intercompany transfer was saved.",
  });
}

export function validateMirrorPosting(req: Request) {
  if (isPhase9LanPrimary()) {
    throw new NormalVoucherMirrorError(
      "IC_VOUCHER_OFFLINE",
      "A two-company cash transfer needs both company ledgers online. Do not queue a standalone voucher.",
      409
    );
  }
  if (req.body.optional === true) {
    throw new NormalVoucherMirrorError(
      "IC_VOUCHER_DRAFT",
      "Save drafts without a posted intercompany balance; confirm the actual transfer before posting."
    );
  }
  const body = ordinary.parse(req.body);
  if (body.entries.length !== 1 || body.entries[0].amount == null) {
    throw new NormalVoucherMirrorError("IC_VOUCHER_ENTRY", "Enter exactly one positive intercompany amount");
  }
  if (req.body.intercompanyMirror == null) {
    throw new NormalVoucherMirrorError(
      "IC_VOUCHER_INPUT",
      "Refresh the voucher and select a posting scope for the linked account."
    );
  }
  const details = mirror.parse(req.body.intercompanyMirror);
  const reqId = req.body.clientRequestId;
  if (typeof reqId !== "string" || !/^[a-zA-Z0-9._:-]{8,110}$/.test(reqId)) {
    throw new NormalVoucherMirrorError(
      "IC_VOUCHER_IDEMPOTENCY",
      "The accounting request identity is missing. Refresh the voucher and retry.",
      422
    );
  }
  return { body, details, reqId };
}
