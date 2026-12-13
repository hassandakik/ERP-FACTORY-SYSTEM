import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { createHash } from "node:crypto";
/** Confirmed physical transfers: destination Payment and Properties Receipt, atomic and audited. */
import { eq, sql } from "drizzle-orm";
import {
  intercompanyAuditEvents,
  intercompanyContainerPayments,
  intercompanyRelationshipPolicies,
  intercompanyPaymentAllocations,
  intercompanyTrades,
} from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { validCutoverDate } from "./payment-core/cutoverAuditCore";
import { isHistoricalOtwTradeTx } from "./payment-core/historicalOtwProvenance";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { sumMoney } from "../../lib/money";
import { cents } from "./payment-core/tradeRevisionMath";
import { type EditIdentity, postingDay, rejectEdit, validateRequestKey, withTradeScope } from "./tradeSync";
import { type PaymentCurrency } from "./payment-core/paymentMoney";
import { INTERCOMPANY_PAYMENT_LOCK_NAMESPACE, releasePaymentAllocationsTx } from "./payment-core/paymentAllocationCore";
import { accessiblePaymentPair, accountTarget } from "./accessiblePaymentPair";
import { paymentLines } from "./confirmMirroredPayment";
import { assertPairedPaymentJournalsTx } from "./verifyPairedPaymentJournals";
import { withCommittedHistoricalLifecycleTx } from "./historical-receipt/committedHistoricalLifecycleAuthority";
import { loadTradeTx } from "./tradeSyncLoadTradeTx";
import { assertHistoricalReceiptAccountingTx } from "./historical-receipt/historicalReceiptAccounting";
export { accessiblePaymentPair } from "./accessiblePaymentPair";
export type { CashRef, ManualPoChoice, MirroredPaymentInput } from "./accessiblePaymentPair";
export { confirmMirroredPayment } from "./confirmMirroredPayment";
export type MirroredReversalInput = {
  paymentId: number;
  requestKey: string;
  reversalDate: string;
  reason: string;
  confirmedSourceReversal: boolean;
  confirmedDestinationReversal: boolean;
};
function validateReversal(input: MirroredReversalInput, historical = false) {
  postingDay(input.reversalDate);
  if (!validCutoverDate(input.reversalDate)) rejectEdit("Invalid reversal calendar date");
  validateRequestKey(input.requestKey);
  if (
    !Number.isSafeInteger(input.paymentId) ||
    input.paymentId < 1 ||
    !input.confirmedSourceReversal ||
    !input.confirmedDestinationReversal ||
    !input.reason ||
    input.reason.trim().length < 3 ||
    input.reason.length > 1000
  ) {
    rejectEdit("Confirm both real cash movements were reversed, with a reason", "IC_PAYMENT_REVERSAL", 422);
  }
  const reversalFingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        paymentId: input.paymentId,
        reversalDate: input.reversalDate,
        reason: input.reason.trim(),
        ...(historical ? { historicalRehearsal: true } : {}),
      })
    )
    .digest("hex");
  return reversalFingerprint;
}
export async function reverseMirroredPayment(input: MirroredReversalInput, actor: EditIdentity) {
  const reversalFingerprint = validateReversal(input);
  const [original] = await db
    .select()
    .from(intercompanyContainerPayments)
    .where(eq(intercompanyContainerPayments.id, input.paymentId));
  if (!original) rejectEdit("Mirrored payment not found", "IC_PAYMENT_NOT_FOUND", 404);
  const pair = await accessiblePaymentPair(original.relationshipId, actor, false);
  return withTradeScope(actor, [pair.sourceCompanyId, pair.destinationCompanyId], () =>
    db.transaction((tx) => reversePaymentTx(tx, input, actor, pair, reversalFingerprint, false))
  );
}

/** Only a newly evidenced historical paired payment can be reversed here.
 * Original external supplier payments, migration clearing and legacy journals
 * are never replayed as new cash. Caller must roll back the disposable test.
 */
export async function rehearseHistoricalPaymentReversalTx(
  tx: DbTransaction,
  input: MirroredReversalInput,
  actor: EditIdentity
) {
  if (process.env.NODE_ENV !== "test" || !hasRolePermission(actor.actorRole, "system.developer"))
    throw new Error("Historical reversal is disposable Developer rehearsal only");
  const fingerprint = validateReversal(input, true);
  const [payment] = await tx
    .select()
    .from(intercompanyContainerPayments)
    .where(eq(intercompanyContainerPayments.id, input.paymentId));
  if (!payment || ![payment.sourceCompanyId, payment.destinationCompanyId].includes(actor.initiatingCompanyId))
    rejectEdit("Historical payment not found or outside company pair");
  const [pair] = await tx
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(eq(intercompanyRelationshipPolicies.id, payment.relationshipId));
  if (!pair) rejectEdit("Original relationship not found");
  return reversePaymentTx(tx, input, actor, pair, fingerprint, true);
}

async function reversePaymentTx(
  tx: DbTransaction,
  input: MirroredReversalInput,
  actor: EditIdentity,
  pair: typeof intercompanyRelationshipPolicies.$inferSelect,
  reversalFingerprint: string,
  historical: boolean
) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${INTERCOMPANY_PAYMENT_LOCK_NAMESPACE}, ${pair.sourceCompanyId})`);
  const [payment] = await tx
    .select()
    .from(intercompanyContainerPayments)
    .where(eq(intercompanyContainerPayments.id, input.paymentId))
    .for("update");
  if (!payment) rejectEdit("Payment was not found");
  if (
    payment.relationshipId !== pair.id ||
    payment.sourceCompanyId !== pair.sourceCompanyId ||
    payment.destinationCompanyId !== pair.destinationCompanyId
  )
    rejectEdit("Original payment company pair changed");
  if (input.reversalDate < payment.paymentDate) rejectEdit("Reversal cannot predate original confirmed cash");
  const [confirmation] = await tx
    .select()
    .from(intercompanyAuditEvents)
    .where(eq(intercompanyAuditEvents.eventKey, "ic-confirmed-payment:" + payment.id));
  const evidence = confirmation?.payload as
    | {
        historicalRehearsal?: boolean;
        historicalCommitted?: boolean;
        noMigrationCreditApplied?: boolean;
        paymentId?: number;
        sourceVoucherId?: number;
        destinationVoucherId?: number;
      }
    | undefined;
  const events = await tx
    .select()
    .from(intercompanyPaymentAllocations)
    .where(eq(intercompanyPaymentAllocations.paymentId, payment.id));
  const tradeIds = [...new Set(events.map((e) => e.tradeId))];
  const historicalIds: number[] = [];
  for (const id of tradeIds) if (await isHistoricalOtwTradeTx(tx, id)) historicalIds.push(id);
  const committed = evidence?.historicalCommitted === true && !historical;
  if (historical || committed) {
    if (
      !confirmation ||
      confirmation.eventType !== "intercompany-confirmed-paired-cash" ||
      confirmation.sourceCompanyId !== payment.sourceCompanyId ||
      confirmation.relationshipId !== payment.relationshipId ||
      (historical
        ? evidence?.historicalRehearsal !== true || evidence.historicalCommitted === true
        : evidence?.historicalRehearsal === true) ||
      evidence?.noMigrationCreditApplied !== true ||
      evidence.paymentId !== payment.id ||
      evidence.sourceVoucherId !== payment.sourceReceiptVoucherId ||
      evidence.destinationVoucherId !== payment.destinationPaymentVoucherId ||
      payment.transactionCurrency !== "USD" ||
      !historicalIds.length ||
      (historical && historicalIds.length !== tradeIds.length)
    )
      rejectEdit("Historical reversal requires the exact new paired cash evidence");
    if (committed) {
      const manual = events.filter((event) => event.allocationKind === "manual");
      if (
        !manual.length ||
        new Set(manual.map((event) => event.tradeId)).size !== manual.length ||
        manual.some((event) => !historicalIds.includes(event.tradeId) || !cents(event.amount).gt(0)) ||
        !sumMoney(manual.map((event) => cents(event.amount))).eq(payment.baseAmount)
      )
        rejectEdit("Original historical cash allocations do not reconcile");
      for (const id of historicalIds) {
        const [trade] = await tx.select().from(intercompanyTrades).where(eq(intercompanyTrades.id, id)).for("update");
        if (
          !trade ||
          trade.relationshipId !== pair.id ||
          trade.sourceCompanyId !== pair.sourceCompanyId ||
          trade.destinationCompanyId !== pair.destinationCompanyId
        )
          rejectEdit("Historical payment trade no longer belongs to the original pair");
        await withCommittedHistoricalLifecycleTx(tx, trade, actor, "payment", async () => {
          if (payment.status !== "reversed") {
            const data = await loadTradeTx(tx, id, true, true);
            await assertHistoricalReceiptAccountingTx(tx, data, input.reversalDate);
          }
        });
      }
    }
  } else if (evidence?.historicalRehearsal || historicalIds.length)
    rejectEdit("Historical paired payment reversal requires dedicated reconciliation", "IC_HISTORICAL_LIFECYCLE_HELD");
  await assertPairedPaymentJournalsTx(tx, payment);
  if (payment.status === "reversed") {
    if (payment.reversalKey === input.requestKey && payment.reversalFingerprint === reversalFingerprint)
      return { paymentId: payment.id, reversed: true, replayed: true };
    rejectEdit("Payment has already been reversed with a different key");
  }
  // Reversal follows ORIGINAL account targets even if the relationship was
  // disabled or remapped after the real transfer. The payment row is immutable.
  const [storedPair] = await tx
    .select()
    .from(intercompanyRelationshipPolicies)
    .where(eq(intercompanyRelationshipPolicies.id, pair.id))
    .for("update");
  if (
    !storedPair ||
    payment.sourceCompanyId !== storedPair.sourceCompanyId ||
    payment.destinationCompanyId !== storedPair.destinationCompanyId
  ) {
    rejectEdit("Original paid company pair is inconsistent");
  }
  const releases = await releasePaymentAllocationsTx(tx, { paymentId: payment.id, actorUserId: actor.actorUserId });
  const currency = payment.transactionCurrency as PaymentCurrency;
  const { src, dst } = await postPaymentReversalVouchersTx(tx, payment, input, actor, currency);
  if (src.replayed || dst.replayed) rejectEdit("Payment reversal journals exist without matching reversal record");
  await tx.execute(sql`SELECT set_config('erp.ic_payment_reversal', ${String(payment.id)}, true)`);
  const [updated] = await tx
    .update(intercompanyContainerPayments)
    .set({
      status: "reversed",
      reversedBy: actor.actorUserId,
      reversedAt: new Date(),
      reversalDate: input.reversalDate,
      reversalReason: input.reason.trim(),
      reversalKey: input.requestKey,
      reversalFingerprint,
      sourceReversalVoucherId: src.voucher.id,
      destinationReversalVoucherId: dst.voucher.id,
    })
    .where(eq(intercompanyContainerPayments.id, payment.id))
    .returning();
  await tx.execute(sql.raw("SELECT set_config('erp.ic_payment_reversal','',true)"));
  if (!updated) rejectEdit("Paired payment disappeared during reversal");
  await assertPairedPaymentJournalsTx(tx, updated);
  await recordPaymentReversalAuditTx(tx, payment, input, actor, {
    currency,
    releases,
    historical,
    committed,
    src,
    dst,
  });
  return {
    paymentId: payment.id,
    reversed: true,
    replayed: false,
    sourceReversalVoucherId: src.voucher.id,
    destinationReversalVoucherId: dst.voucher.id,
  };
}

type IntercompanyPaymentRow = typeof intercompanyContainerPayments.$inferSelect;
type ReversalVoucher = Awaited<ReturnType<typeof postErpVoucherTx>>;

// Post the source and destination reversal journals, in that order, against the
// ORIGINAL payment's accounts and historical rate.
async function postPaymentReversalVouchersTx(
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

async function recordPaymentReversalAuditTx(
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
