// Extracted from ./voucherCreateRoutes.ts
import type { Request } from "express";
import { PostingValidationError } from "../../services/accounting/centralPostingEngine";
import { stockVoucherTypeRefusal } from "../../services/accounting/stockVoucherTypes";
import { type VoucherWithEntriesCreateInput } from "../../services/accounting/voucher/voucherWithEntriesCreate";
import { RequestRefusal } from "../../lib/requestRefusal";
import {
  erpRequestSourceId,
  sessionPostingActor,
} from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import {
  validateManualVoucherEntryAmounts,
  type ValidatedManualVoucherTotals,
} from "../../services/accounting/manualVoucherEntryValidation";

/**
 * Parse and pre-check POST /api/vouchers/with-entries into the service input. A refusal
 * is thrown as RequestRefusal with the status and body the route always sent.
 */
export function voucherWithEntriesCreateInput(req: Request): VoucherWithEntriesCreateInput {
  const { voucher, entries } = req.body;
  // Wave 12: stock adjustment types come only from POST /api/stock-adjustments.
  const stockTypeRefusal = stockVoucherTypeRefusal(voucher?.voucherType);
  if (stockTypeRefusal) throw new RequestRefusal(stockTypeRefusal.status, stockTypeRefusal.body);
  const companyId = req.session.currentCompanyId;
  if (!companyId) throw new RequestRefusal(400, { message: "No company selected" });
  if (!voucher || !entries || !Array.isArray(entries) || entries.length === 0) {
    throw new RequestRefusal(400, { message: "Voucher and entries are required" });
  }
  // Payloads the central engine does not take land here, so apply its
  // amount rules: exact decimal balance, no negative or both-sided lines.
  let validatedTotals: ValidatedManualVoucherTotals;
  try {
    validatedTotals = validateManualVoucherEntryAmounts(entries, { optional: voucher.optional === true });
  } catch (validationError: unknown) {
    if (validationError instanceof PostingValidationError) {
      throw new RequestRefusal(400, { message: validationError.message, code: validationError.code });
    }
    throw validationError;
  }
  const idempotencyHeader = String(req.get("X-Idempotency-Key") ?? "").trim();
  return {
    companyId,
    user: { userId: String(req.session.userId), username: req.session.username || "unknown" },
    actor: sessionPostingActor(req, "Voucher with entries"),
    sourceId: `${companyId}:${idempotencyHeader || String(voucher.voucherNumber ?? "") || erpRequestSourceId(req)}`,
    idempotencyKey: idempotencyHeader || null,
    voucher,
    entries,
    validatedTotals,
  };
}
