// Extracted from ./paymentSync.ts
import { intercompanyAuditEvents, intercompanyContainerPayments } from "@shared/schema";
import { type DbTransaction } from "../../db";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { type EditIdentity } from "./tradeSync";
import { type PaymentCurrency } from "./payment-core/paymentMoney";
import { releasePaymentAllocationsTx } from "./payment-core/paymentAllocationCore";
import { accountTarget } from "./accessiblePaymentPair";
import { paymentLines } from "./confirmMirroredPayment";

export type MirroredReversalInput = {
  paymentId: number;
  requestKey: string;
  reversalDate: string;
  reason: string;
  confirmedSourceReversal: boolean;
  confirmedDestinationReversal: boolean;
};

type IntercompanyPaymentRow = typeof intercompanyContainerPayments.$inferSelect;
type ReversalVoucher = Awaited<ReturnType<typeof postErpVoucherTx>>;

// Post the source and destination reversal journals, in that order, against the
// ORIGINAL payment's accounts and historical rate.
export async function postPaymentReversalVouchersTx(
  tx: DbTransaction,
  payment: IntercompanyPaymentRow,
  input: MirroredReversalInput,
  actor: EditIdentity,
  currency: PaymentCurrency
) {
  const src = await postErpVoucherTx(tx, {
    companyId: payment.sourceCompanyId,
    voucherType: "Payment",
    voucherDate: input.reversalDate,
    currency,
    exchangeRate: payment.historicalRate,
    sourceModule: "INTERCOMPANY_CONTAINER",
    description: "Actual reversal of Properties receipt " + payment.transferReference,
    source: { type: "ic-paired-receipt-reversed", id: input.requestKey },
    actor: { userId: actor.actorUserId, reason: input.reason.trim() },
    lines: paymentLines(
      payment.baseAmount,
      currency,
      payment.transactionAmount,
      payment.historicalRate,
      { ledgerAccountId: payment.sourceReceivableAccountId },
      accountTarget({ type: payment.sourceCashType as "bank" | "cash", id: payment.sourceCashId })
    ),
  });
  const dst = await postErpVoucherTx(tx, {
    companyId: payment.destinationCompanyId,
    voucherType: "Receipt",
    voucherDate: input.reversalDate,
    currency,
    exchangeRate: payment.historicalRate,
    sourceModule: "INTERCOMPANY_CONTAINER",
    description: "Actual reversal of destination payment " + payment.transferReference,
    source: { type: "ic-paired-payment-reversed", id: input.requestKey },
    actor: { userId: actor.actorUserId, reason: input.reason.trim() },
    lines: paymentLines(
      payment.baseAmount,
      currency,
      payment.transactionAmount,
      payment.historicalRate,
      accountTarget({ type: payment.destinationCashType as "bank" | "cash", id: payment.destinationCashId }),
      { supplierId: payment.destinationSupplierId }
    ),
  });
  return { src, dst };
}

export async function recordPaymentReversalAuditTx(
  tx: DbTransaction,
  payment: IntercompanyPaymentRow,
  input: MirroredReversalInput,
  actor: EditIdentity,
  reversal: {
    currency: PaymentCurrency;
    releases: Awaited<ReturnType<typeof releasePaymentAllocationsTx>>;
    historical: boolean;
    committed: boolean;
    src: ReversalVoucher;
    dst: ReversalVoucher;
  }
) {
  const { currency, releases, historical, committed, src, dst } = reversal;
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: "ic-payment-reversal:" + payment.id,
    relationshipId: payment.relationshipId,
    sourceCompanyId: payment.sourceCompanyId,
    actorUserId: actor.actorUserId,
    eventType: "intercompany-paired-cash-reversed",
    sourceReference: payment.transferReference,
    payload: {
      originalPaymentId: payment.id,
      originalCurrency: currency,
      historicalRate: payment.historicalRate,
      reversalDate: input.reversalDate,
      reversalKey: input.requestKey,
      reversedAllocations: releases,
      ...(historical ? { historicalRehearsal: true, noMigrationCreditApplied: true } : {}),
      ...(committed ? { historicalCommitted: true, noMigrationCreditApplied: true } : {}),
      sourceReversalVoucherId: src.voucher.id,
      destinationReversalVoucherId: dst.voucher.id,
    },
  });
}
