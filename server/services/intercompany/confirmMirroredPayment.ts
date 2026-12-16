// Extracted from ./paymentSync.ts to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents, intercompanyContainerPayments, intercompanyPaymentAllocations } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { sumMoney } from "../../lib/money";
import { type ErpVoucherLine, postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { type EditIdentity, rejectEdit, withTradeScope } from "./tradeSync";
import { cents } from "./payment-core/tradeRevisionMath";
import type { PaymentCurrency } from "./payment-core/paymentMoney";
import { INTERCOMPANY_PAYMENT_LOCK_NAMESPACE, paymentAvailableTx } from "./payment-core/paymentAllocationCore";
import { assertPairedPaymentJournalsTx } from "./verifyPairedPaymentJournals";
import { isHistoricalOtwTradeTx } from "./payment-core/historicalOtwProvenance";

type PaymentMode = "regular" | "rehearsal" | "committed";
function historicalPaymentEvidence(mode: PaymentMode) {
  return mode === "rehearsal"
    ? { historicalRehearsal: true as const }
    : mode === "committed"
      ? { historicalCommitted: true as const }
      : {};
}
import {
  accessiblePaymentPair,
  accountTarget,
  activePaymentPairTx,
  checkAccount,
  checkChosenPos,
  validatePayment,
  type MirroredPaymentInput,
} from "./accessiblePaymentPair";
import { defined } from "@shared/defined";

export function paymentLines(
  usd: string,
  currency: PaymentCurrency,
  native: string,
  rate: string,
  debit: Pick<ErpVoucherLine, "bankAccountId" | "ledgerAccountId" | "supplierId">,
  credit: Pick<ErpVoucherLine, "bankAccountId" | "ledgerAccountId" | "supplierId">
): ErpVoucherLine[] {
  const transaction = currency === "USD" ? {} : { transaction: { currency, amount: native, rate } };
  return [
    { ...debit, debit: usd, narration: "Confirmed paired intercompany payment", ...transaction },
    { ...credit, credit: usd, narration: "Confirmed paired intercompany payment", ...transaction },
  ];
}

function reviewedPayment(input: MirroredPaymentInput, mode: PaymentMode = "regular") {
  const { native, rate, base, currency } = validatePayment(input);
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        ...historicalPaymentEvidence(mode),
        pair: input.relationshipId,
        paymentDate: input.paymentDate,
        currency,
        native: native.toFixed(6),
        rate: rate.toFixed(10),
        base: base.toFixed(2),
        transferReference: input.transferReference.trim(),
        confirmationEvidence: input.confirmationEvidence.trim(),
        reason: input.reason.trim(),
        sourceCash: input.sourceReceiptAccount,
        destinationCash: input.destinationPaymentAccount,
        allocations: [...input.allocations]
          .map((a) => ({
            tradeId: a.tradeId,
            version: a.expectedVersion,
            amount: cents(a.amount).toFixed(2),
          }))
          .sort((a, b) => a.tradeId - b.tradeId),
      })
    )
    .digest("hex");
  return { native, rate, base, currency, fingerprint };
}

export async function confirmMirroredPayment(input: MirroredPaymentInput, actor: EditIdentity) {
  validatePayment(input);
  const pair = await accessiblePaymentPair(input.relationshipId, actor);
  return withTradeScope(actor, [pair.sourceCompanyId, pair.destinationCompanyId], () =>
    db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(${INTERCOMPANY_PAYMENT_LOCK_NAMESPACE}, ${pair.sourceCompanyId})`
      );
      const historical = await Promise.all(
        input.allocations.map((choice) => isHistoricalOtwTradeTx(tx, choice.tradeId))
      );
      const mode: PaymentMode = historical.some(Boolean) ? "committed" : "regular";
      const reviewed = reviewedPayment(input, mode);
      if (
        mode === "committed" &&
        (!historical.every(Boolean) ||
          reviewed.currency !== "USD" ||
          !sumMoney(input.allocations.map((a) => cents(a.amount))).eq(reviewed.base))
      )
        rejectEdit("Historical settlement requires new USD cash fully allocated only to historical POs");
      return applyMirroredPaymentTx(tx, input, actor, pair, reviewed, mode);
    })
  );
}

/** Only new explicitly evidenced USD cash, allocated to historical resales.
 * Never apply an old supplier payment or migration clearing as cash. Caller
 * owns the disposable rollback-only transaction. No HTTP caller. */
export async function rehearseHistoricalMirroredPaymentTx(
  tx: DbTransaction,
  input: MirroredPaymentInput,
  actor: EditIdentity
) {
  if (process.env.NODE_ENV !== "test" || !hasRolePermission(actor.actorRole, "system.developer"))
    throw new Error("Historical payment is restricted to disposable Developer rehearsals");
  const reviewed = reviewedPayment(input, "rehearsal");
  if (
    reviewed.currency !== "USD" ||
    !input.allocations.length ||
    !sumMoney(input.allocations.map((a) => cents(a.amount))).eq(reviewed.base)
  )
    throw new Error("Historical payment rehearsal requires fully allocated new USD cash");
  const pair = await activePaymentPairTx(tx, input.relationshipId);
  if (![pair.sourceCompanyId, pair.destinationCompanyId].includes(actor.initiatingCompanyId))
    rejectEdit("Historical payment actor does not belong to pair");
  return applyMirroredPaymentTx(tx, input, actor, pair, reviewed, "rehearsal");
}

/** A repeated request key replays its confirmed payment, or is refused if it named another payment. */
async function replayedPaymentTx(
  tx: DbTransaction,
  duplicate: typeof intercompanyContainerPayments.$inferSelect,
  relationshipId: number,
  fingerprint: string
) {
  if (
    duplicate.relationshipId !== relationshipId ||
    duplicate.status !== "confirmed" ||
    duplicate.requestFingerprint !== fingerprint
  ) {
    rejectEdit("Payment key already belongs to a different transaction", "IC_PAYMENT_REPLAY");
  }
  await assertPairedPaymentJournalsTx(tx, duplicate);
  const available = await paymentAvailableTx(tx, duplicate.id);
  return {
    paymentId: duplicate.id,
    usdAmount: duplicate.baseAmount,
    sourceVoucherId: duplicate.sourceReceiptVoucherId,
    destinationVoucherId: duplicate.destinationPaymentVoucherId,
    unallocatedCredit: available.toFixed(2),
    replayed: true,
  };
}

async function applyMirroredPaymentTx(
  tx: DbTransaction,
  input: MirroredPaymentInput,
  actor: EditIdentity,
  pair: Awaited<ReturnType<typeof accessiblePaymentPair>>,
  reviewed: ReturnType<typeof reviewedPayment>,
  mode: PaymentMode
) {
  const { native, rate, base, currency, fingerprint } = reviewed;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${INTERCOMPANY_PAYMENT_LOCK_NAMESPACE}, ${pair.sourceCompanyId})`);
  const [duplicate] = await tx
    .select()
    .from(intercompanyContainerPayments)
    .where(eq(intercompanyContainerPayments.requestKey, input.requestKey));
  if (duplicate) return replayedPaymentTx(tx, duplicate, input.relationshipId, fingerprint);
  const fresh = await activePaymentPairTx(tx, pair.id);
  await checkAccount(tx, fresh.sourceCompanyId, input.sourceReceiptAccount);
  await checkAccount(tx, fresh.destinationCompanyId, input.destinationPaymentAccount);
  await checkChosenPos(
    tx,
    fresh,
    input.allocations,
    base.toFixed(2),
    mode !== "regular" ? input.paymentDate : undefined,
    mode === "committed" ? actor : undefined
  );
  const source = await postErpVoucherTx(tx, {
    companyId: fresh.sourceCompanyId,
    voucherType: "Receipt",
    voucherDate: input.paymentDate,
    currency,
    exchangeRate: rate.toFixed(10),
    sourceModule: "INTERCOMPANY_CONTAINER",
    description: "Actual confirmed receipt " + input.transferReference.trim(),
    source: { type: "ic-paired-receipt", id: input.requestKey },
    actor: { userId: actor.actorUserId, reason: input.reason.trim() },
    lines: paymentLines(
      base.toFixed(2),
      currency,
      native.toFixed(6),
      rate.toFixed(10),
      accountTarget(input.sourceReceiptAccount),
      { ledgerAccountId: defined(fresh.sourceReceivableAccountId, "pair sourceReceivableAccountId") }
    ),
  });
  const destination = await postErpVoucherTx(tx, {
    companyId: fresh.destinationCompanyId,
    voucherType: "Payment",
    voucherDate: input.paymentDate,
    currency,
    exchangeRate: rate.toFixed(10),
    sourceModule: "INTERCOMPANY_CONTAINER",
    description: "Actual confirmed payment " + input.transferReference.trim(),
    source: { type: "ic-paired-payment", id: input.requestKey },
    actor: { userId: actor.actorUserId, reason: input.reason.trim() },
    lines: paymentLines(
      base.toFixed(2),
      currency,
      native.toFixed(6),
      rate.toFixed(10),
      { supplierId: defined(fresh.destinationSupplierId, "pair destinationSupplierId") },
      accountTarget(input.destinationPaymentAccount)
    ),
  });
  if (source.replayed || destination.replayed)
    rejectEdit("Paired payment vouchers exist without their matching payment record");
  const [payment] = await tx
    .insert(intercompanyContainerPayments)
    .values({
      relationshipId: fresh.id,
      sourceCompanyId: fresh.sourceCompanyId,
      destinationCompanyId: fresh.destinationCompanyId,
      requestKey: input.requestKey,
      requestFingerprint: fingerprint,
      transferReference: input.transferReference.trim(),
      confirmationEvidence: input.confirmationEvidence.trim(),
      paymentDate: input.paymentDate,
      transactionCurrency: currency,
      transactionAmount: native.toFixed(6),
      historicalRate: rate.toFixed(10),
      baseAmount: base.toFixed(2),
      sourceCashType: input.sourceReceiptAccount.type,
      sourceCashId: input.sourceReceiptAccount.id,
      destinationCashType: input.destinationPaymentAccount.type,
      destinationCashId: input.destinationPaymentAccount.id,
      sourceReceivableAccountId: defined(fresh.sourceReceivableAccountId, "pair sourceReceivableAccountId"),
      destinationSupplierId: defined(fresh.destinationSupplierId, "pair destinationSupplierId"),
      sourceReceiptVoucherId: source.voucher.id,
      destinationPaymentVoucherId: destination.voucher.id,
      status: "confirmed",
      createdBy: actor.actorUserId,
    })
    .returning();
  await assertPairedPaymentJournalsTx(tx, payment);
  for (const choice of input.allocations) {
    await tx.insert(intercompanyPaymentAllocations).values({
      paymentId: payment.id,
      tradeId: choice.tradeId,
      amount: cents(choice.amount).toFixed(2),
      allocationKind: "manual",
      requestKey: "ic-manual-payment:" + payment.id + ":" + choice.tradeId,
      createdBy: actor.actorUserId,
      reason: "Explicit customer-selected purchase order payment",
    });
  }
  const applied = sumMoney(input.allocations.map((c) => cents(c.amount)));
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: "ic-confirmed-payment:" + payment.id,
    relationshipId: fresh.id,
    sourceCompanyId: fresh.sourceCompanyId,
    actorUserId: actor.actorUserId,
    eventType: "intercompany-confirmed-paired-cash",
    sourceReference: input.transferReference.trim(),
    payload: {
      paymentId: payment.id,
      baseAmount: base.toFixed(2),
      transactionAmount: native.toFixed(6),
      currency,
      historicalRate: rate.toFixed(10),
      sourceVoucherId: source.voucher.id,
      destinationVoucherId: destination.voucher.id,
      allocations: input.allocations,
      unallocatedCredit: base.minus(applied).toFixed(2),
      ...historicalPaymentEvidence(mode),
      ...(mode !== "regular" ? { noMigrationCreditApplied: true } : {}),
    },
  });
  return {
    paymentId: payment.id,
    usdAmount: base.toFixed(2),
    sourceVoucherId: source.voucher.id,
    destinationVoucherId: destination.voucher.id,
    unallocatedCredit: base.minus(applied).toFixed(2),
    replayed: false,
  };
}
