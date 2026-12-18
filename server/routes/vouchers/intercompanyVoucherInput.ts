import type { Request } from "express";
import { NormalVoucherMirrorError } from "../../services/intercompany/normalVoucherMatching";
/**
 * Canonical Payment/Receipt interception for configured intercompany accounts.
 * This runs BEFORE both the central posting route and the legacy fallback.
 * Only a verified Properties-only receipt may pass through for a recognized pair.
 * All matched payments use confirmMirroredPayment's existing atomic, audited,
 * idempotent two-company journal (never post the ordinary voucher first).
 */
import { z } from "zod";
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

export function validatedPosting(req:Request){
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
return {body,details};
}
