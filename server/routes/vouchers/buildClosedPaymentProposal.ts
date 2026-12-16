// Extracted from ./voucherPaymentRoutes.ts
import { computePaymentReceiptVoucherTotals } from "../../services/accounting/payment-receipt-voucher-posting/computePaymentReceiptVoucherTotals";
import { buildPaymentReceiptVoucherEntries } from "../../services/accounting/payment-receipt-voucher-posting/buildPaymentReceiptVoucherEntries";
import type { Request } from "express";
import { type DbTransaction } from "../../db";
import {
  type PaymentReceiptEditBody,
  type PaymentReceiptEditPlan,
} from "../../services/accounting/payment-receipt/paymentReceiptVoucherEdit";

/** The proposed replacement voucher of a closed-period payment/receipt correction, built from the edit body. */
export async function buildClosedPaymentProposal(
  tx: DbTransaction,
  p: {
    req: Request;
    companyId: number;
    editBody: PaymentReceiptEditBody;
    editPlan: PaymentReceiptEditPlan;
  }
) {
  const { req, companyId, editBody, editPlan } = p;
  const input = {
    ...editBody,
    companyId,
    currency: editPlan.currency,
    exchangeRate: editPlan.rate == null ? null : String(editPlan.rate),
    sourceId: "preview-only",
    actor: { userId: req.session.userId, username: req.session.username },
    reason: "Closed-period payment correction",
  };
  const plan = computePaymentReceiptVoucherTotals(input, tx);
  const built = await buildPaymentReceiptVoucherEntries(plan);
  return {
    voucher: {
      companyId,
      voucherType: editBody.voucherType,
      voucherDate: editBody.voucherDate,
      effectiveDate: editBody.effectiveDate || null,
      currency: editPlan.currency,
      optional: editBody.optional ?? false,
      totalAmount: editPlan.baseTotal.toFixed(6),
      description: editBody.notes || null,
    },
    entries: built.voucherEntriesToCreate,
  };
}
