/** A payment is recorded only after both real cash movements are confirmed. All
 * allocations, both journals, and reversal links share a single DB transaction. */
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { getCompanyRequestRuntimeContext } from "../security/companyRequestRuntimeContext";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { assertOpenCashDate, postCashLeg, reverseCashLeg } from "./retail-sack-custody/factorySackPaymentJournals";
import { SackCompanyAccessError } from "./sackCompanyPermissions";
import { PAYMENT, REVERSAL } from "./retail-sack-custody/factorySackSettlementEvidence";
import {
  paymentLeg,
  assertSameTrip,
  confirmFactorySackPaymentSchema,
  paymentEvidence,
  positiveId,
  reverseFactorySackPaymentSchema,
  reversalEvidence,
  sackPaymentEnabled,
  type TripIdentity,
} from "./factorySackPaymentContracts";
import { allocateSackPayment } from "./retail-sack-custody/factorySackPaymentModel.mjs";
import {
  readFactorySackTripReconciliationTx,
  resolveFactorySackTripForIntakeTx,
} from "./readFactorySackTripReconciliation";
import { withPairedCashLeg } from "./sackPairedCashPostingGuard";
export { sackPaymentEnabled, confirmFactorySackPaymentSchema, reverseFactorySackPaymentSchema };
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
async function prepare(tx: DbTransaction, companyId: number, sackId: number) {
  const request = getCompanyRequestRuntimeContext();
  if (request?.companyId !== companyId || !["owner", "developer"].includes(request.role.toLowerCase()))
    throw new SackCompanyAccessError("Paired cash posting requires an authorized Retail finance owner");
  if (!sackPaymentEnabled()) throw Error("Paired sack payments are disabled");
  const source = await resolveFactorySackTripForIntakeTx(tx, companyId, sackId);
  const review = await readFactorySackTripReconciliationTx(tx, source);
  if (!review.paymentAvailable)
    throw new SackCompanyAccessError(
      "Unrestricted Owner or Developer membership and voucher permissions in both companies are required to post cash"
    );
  const trip: TripIdentity = {
    ...source,
    financialId: review.financialId,
    revision: review.revision,
    sourceFingerprint: review.sourceFingerprint,
  };
  await assertTransactionCompanyScope(tx, companyId);
  return { review, trip, userId: request.userId };
}
async function eventByKey(tx: DbTransaction, companyId: number, key: string) {
  const [event] = await tx
    .select()
    .from(retailStockOperations)
    .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.idempotencyKey, key)))
    .limit(1)
    .for("update");
  return event;
}

type PaymentInput = typeof confirmFactorySackPaymentSchema._output;
type SettlementReview = Awaited<ReturnType<typeof prepare>>["review"];
type Witness = {
  eventType: string;
  eventId: number;
  paymentId: number;
  factoryVoucherId: number;
  retailVoucherId: number;
  requestFingerprint: string;
};
async function saveFactoryWitness(tx: DbTransaction, trip: TripIdentity, witness: Witness, userId: string) {
  await assertTransactionCompanyScope(tx, trip.factoryCompanyId);
  await tx.insert(retailStockOperations).values({
    companyId: trip.factoryCompanyId,
    operationType: "sack_cash_factory_witness",
    idempotencyKey: "sack-witness:" + witness.eventId,
    referenceId: String(trip.financialId),
    createdBy: userId,
    metadata: { ...trip, ...witness },
  });
  await assertTransactionCompanyScope(tx, trip.retailCompanyId);
}

function assertPaymentAllocations(review: SettlementReview, input: PaymentInput) {
  if (review.settlement.unallocatedPartyActivity)
    throw Error("Allocate existing party payments/opening balances before recording additional cash");
  allocateSackPayment(input.amount, input.allocations, review.settlement.remainingByReceipt);
  for (const a of input.allocations) {
    const receipt = review.lines.find((l) => l.receiptId === a.receiptId && l.status === "confirmed");
    if (!receipt || !("invoiceDate" in receipt) || !receipt.invoiceDate || input.paymentDate < receipt.invoiceDate)
      throw Error("Payment cannot precede its confirmed receipt");
  }
}

async function assertPaymentAccounts(
  tx: DbTransaction,
  trip: TripIdentity,
  review: SettlementReview,
  input: PaymentInput
) {
  for (const side of ["factory", "retail"] as const) {
    const cash = side === "factory" ? input.factoryCash : input.retailCash;
    if (!review.paymentAccounts[side].some((c) => c.id === cash.id && c.type === cash.type))
      throw Error("Choose a valid company cash or bank account");
    await assertOpenCashDate(tx, side === "factory" ? trip.factoryCompanyId : trip.retailCompanyId, input.paymentDate);
  }
}

async function assertUnusedTransfer(tx: DbTransaction, trip: TripIdentity, input: PaymentInput) {
  const companyId = trip.retailCompanyId;
  await assertTransactionCompanyScope(tx, companyId);
  const [duplicate] = await tx
    .select({ id: retailStockOperations.id })
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.operationType, PAYMENT),
        sql`${retailStockOperations.metadata}->>'factoryCompanyId'=${String(trip.factoryCompanyId)} AND
       lower(trim(${retailStockOperations.metadata}->>'transferReference'))=lower(${input.transferReference})`
      )
    )
    .limit(1);
  if (duplicate) throw Error("Transfer reference already recorded for this company pair");
}

async function readFactoryReceivable(tx: DbTransaction, trip: TripIdentity, input: PaymentInput) {
  await assertTransactionCompanyScope(tx, trip.factoryCompanyId);
  // Credit exactly the AR target of the posted dispatch, including its linked
  // ledger if the original entry carries both customer and ledger IDs.
  const original = resultRows(
    await tx.execute(sql`
     SELECT e.ledger_account_id AS ledger,MAX(v.voucher_date)::text AS date FROM vouchers v
     JOIN voucher_entries e ON e.company_id=v.company_id AND e.voucher_id=v.id
     WHERE v.company_id=${trip.factoryCompanyId} AND e.customer_id=${trip.customerId} AND e.debit_amount>0
       AND ((v.voucher_number=${"FDTR-" + trip.factoryCompanyId + "-" + trip.dispatchId + "-" + trip.revision} AND v.source_module='FACTORY')
         OR EXISTS (SELECT 1 FROM customer_order_charges charge JOIN customer_orders ord ON ord.id=charge.order_id
             WHERE ord.company_id=v.company_id AND ord.id=${trip.orderId} AND ord.status='FINALIZED'
               AND charge.voucher_id=v.id AND ord.customer_id=e.customer_id))
       AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,FALSE) GROUP BY e.ledger_account_id`)
  );
  if (original.length !== 1 || input.paymentDate < String(original[0].date))
    throw Error("Original Factory receivable account or posting date does not reconcile");
  return original[0].ledger == null ? null : positiveId.parse(Number(original[0].ledger));
}

async function readOriginalPayment(tx: DbTransaction, companyId: number, paymentId: number, trip: TripIdentity) {
  const [event] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, paymentId),
        eq(retailStockOperations.operationType, PAYMENT)
      )
    )
    .limit(1)
    .for("update");
  if (!event) throw Error("Original payment is missing");
  const m = paymentEvidence.parse(event.metadata);
  assertSameTrip(m, trip);
  return m;
}

export async function confirmFactorySackPayment(companyId: number, sackId: number, raw: unknown) {
  const input = confirmFactorySackPaymentSchema.parse(raw);
  return db.transaction(async (tx) => {
    const { review, trip, userId } = await prepare(tx, companyId, sackId),
      requestFingerprint = hash({ trip, input });
    const key = "sack-cash-pay:" + input.requestKey;
    const prior = await eventByKey(tx, companyId, key);
    if (prior) {
      const m = paymentEvidence.parse(prior.metadata);
      assertSameTrip(m, trip);
      if (prior.operationType !== PAYMENT || m.requestFingerprint !== requestFingerprint)
        throw Error("Payment request key conflicts with existing evidence");
      return {
        paymentId: prior.id,
        factoryVoucherId: m.factoryVoucherId,
        retailVoucherId: m.retailVoucherId,
        replayed: true,
      };
    }

    assertPaymentAllocations(review, input);
    await assertPaymentAccounts(tx, trip, review, input);
    await assertUnusedTransfer(tx, trip, input);
    const factoryReceivableLedgerId = await readFactoryReceivable(tx, trip, input);
    const common = { ...trip, ...input, requestFingerprint, factoryReceivableLedgerId };
    await assertTransactionCompanyScope(tx, companyId);
    const [event] = await tx
      .insert(retailStockOperations)
      .values({
        companyId,
        operationType: PAYMENT,
        idempotencyKey: key,
        referenceId: String(trip.financialId),
        createdBy: userId,
        metadata: common,
      })
      .returning({ id: retailStockOperations.id });
    const factoryVoucherId = await withPairedCashLeg(tx, trip.factoryCompanyId, () =>
      postCashLeg(tx, paymentLeg(common, event.id, "factory"), input.paymentDate, input.transferReference, userId)
    );
    const retailVoucherId = await withPairedCashLeg(tx, companyId, () =>
      postCashLeg(tx, paymentLeg(common, event.id, "retail"), input.paymentDate, input.transferReference, userId)
    );
    await tx
      .update(retailStockOperations)
      .set({ metadata: { ...common, factoryVoucherId, retailVoucherId } })
      .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, event.id)));

    await saveFactoryWitness(
      tx,
      trip,
      {
        eventType: PAYMENT,
        eventId: event.id,
        paymentId: event.id,
        factoryVoucherId,
        retailVoucherId,
        requestFingerprint,
      },
      userId
    );
    return {
      paymentId: event.id,
      factoryVoucherId,
      retailVoucherId,
      replayed: false,
    };
  });
}
export async function reverseFactorySackPayment(companyId: number, sackId: number, paymentId: number, raw: unknown) {
  positiveId.parse(paymentId);
  const input = reverseFactorySackPaymentSchema.parse(raw);
  return db.transaction(async (tx) => {
    const { review, trip, userId } = await prepare(tx, companyId, sackId);
    const active = review.settlement.payments.find((p) => p.paymentId === paymentId);
    if (!active) throw Error("Payment not found on this dispatch");
    const requestFingerprint = hash({ trip, paymentId, input }),
      key = "sack-cash-reverse:" + input.requestKey;
    const prior = await eventByKey(tx, companyId, key);
    if (prior) {
      const r = reversalEvidence.parse(prior.metadata);
      assertSameTrip(r, trip);
      if (prior.operationType !== REVERSAL || r.paymentId !== paymentId || r.requestFingerprint !== requestFingerprint)
        throw Error("Reversal request key conflicts with existing evidence");
      return {
        paymentId,
        factoryVoucherId: r.factoryVoucherId,
        retailVoucherId: r.retailVoucherId,
        replayed: true,
      };
    }
    if (active.reversed || input.reversalDate < active.paymentDate)
      throw Error("Payment already reversed or reversal predates actual payment");
    const m = await readOriginalPayment(tx, companyId, paymentId, trip);
    await assertOpenCashDate(tx, trip.factoryCompanyId, input.reversalDate);
    await assertOpenCashDate(tx, companyId, input.reversalDate);
    const reverse = (side: "factory" | "retail", id: number) =>
      reverseCashLeg(tx, paymentLeg(m, paymentId, side), {
        originalId: id,
        originalDate: m.paymentDate,
        date: input.reversalDate,
        reason: input.reason,
        userId,
      });
    const factoryVoucherId = await withPairedCashLeg(tx, trip.factoryCompanyId, () =>
      reverse("factory", m.factoryVoucherId)
    );
    const retailVoucherId = await withPairedCashLeg(tx, companyId, () => reverse("retail", m.retailVoucherId));
    const [reversal] = await tx
      .insert(retailStockOperations)
      .values({
        companyId,
        operationType: REVERSAL,
        idempotencyKey: key,
        referenceId: String(trip.financialId),
        createdBy: userId,
        metadata: {
          ...trip,
          ...input,
          requestFingerprint,
          paymentId,
          factoryVoucherId,
          retailVoucherId,
        },
      })
      .returning({ id: retailStockOperations.id });

    await saveFactoryWitness(
      tx,
      trip,
      { eventType: REVERSAL, eventId: reversal.id, paymentId, factoryVoucherId, retailVoucherId, requestFingerprint },
      userId
    );
    return { paymentId, factoryVoucherId, retailVoucherId, replayed: false };
  });
}
