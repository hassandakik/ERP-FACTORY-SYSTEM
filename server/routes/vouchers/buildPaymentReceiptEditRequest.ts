// Extracted from ./centralPaymentReceiptLifecycleRoute.ts
import { correctClosedManagementLedgerTx } from "../../services/accounting/closedManagementLedgerCorrection";
import { getActiveCompanyPermissionContext } from "../../services/security/activeCompanyPermissionContext";
import type { Request } from "express";
import { type DbTransaction } from "../../db";
import { buildPaymentReceiptPostingRequest } from "../../services/accounting/payment-receipt/paymentReceiptPosting";
import { assertVoucherEditableTx } from "../../services/accounting/voucherCorrection";
import {
  buildLegacyPaymentReceiptEditTarget,
  type CentralPaymentReceiptBody,
} from "./buildLegacyPaymentReceiptEditTarget";
import { expectedVoucherVersion } from "../../services/accounting/voucher/voucherEditVersion";

export function buildPaymentReceiptEditRequest(p: {
  req: Request;
  companyId: number;
  voucherId: number;
  voucherNumber: string;
  body: CentralPaymentReceiptBody;
}) {
  const { req, companyId, voucherId, voucherNumber, body } = p;
  return buildPaymentReceiptPostingRequest({
    companyId,
    voucherNumber,
    voucherType: body.voucherType,
    voucherDate: body.voucherDate,
    paymentAccountType: body.paymentAccountType,
    paymentAccountId: body.paymentAccountId,
    paymentAccountNarration: body.paymentAccountNarration,
    entries: body.entries,
    notes: body.notes,
    currency: body.currency || "USD",
    exchangeRate: body.exchangeRate ?? null,
    effectiveDate: body.effectiveDate || null,
    clientRequestId: body.clientRequestId || `payment-receipt-update-${voucherId}-${Date.now()}`,
    actor: {
      userId: req.session.userId ?? null,
      username: req.session.username || "unknown",
      reason: `${body.voucherType} voucher update`,
    },
    resolveTarget: async (accountType, accountId) => buildLegacyPaymentReceiptEditTarget(accountType, accountId),
  });
}

/** A closed-period management voucher is corrected (current-period reversal + replacement) before any ordinary edit. */
export function correctClosedPaymentReceiptTx(
  tx: DbTransaction,
  p: {
    req: Request;
    companyId: number;
    voucherId: number;
    liveAccess: Awaited<ReturnType<typeof getActiveCompanyPermissionContext>>;
    built: Awaited<ReturnType<typeof buildPaymentReceiptPostingRequest>>;
    body: CentralPaymentReceiptBody;
  }
) {
  return correctClosedManagementLedgerTx(tx, {
    companyId: p.companyId,
    voucherId: p.voucherId,
    role: p.liveAccess.role,
    actor: { userId: p.liveAccess.userId, username: p.req.session.username || "unknown" },
    proposed: p.built.request,
    versionCheck: {
      expectedVersion: expectedVoucherVersion(p.body),
      route: "PATCH /api/vouchers/:id/payment-receipt",
    },
  });
}

/** Phase 22 A (correction policy): open period only (409 VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD otherwise). */
export function assertPaymentReceiptEditableTx(
  tx: DbTransaction,
  p: { companyId: number; voucherId: number; body: CentralPaymentReceiptBody }
) {
  const { companyId, voucherId, body } = p;
  return assertVoucherEditableTx(tx, voucherId, {
    companyId,
    newVoucherDate: String(body.voucherDate),
    newEffectiveDate: body.effectiveDate ? String(body.effectiveDate) : null,
    versionCheck: {
      expectedVersion: expectedVoucherVersion(body),
      route: "PATCH /api/vouchers/:id/payment-receipt",
    },
  });
}
