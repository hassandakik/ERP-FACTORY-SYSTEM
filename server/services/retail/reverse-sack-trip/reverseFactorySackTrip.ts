import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { companyBusinessDate } from "../../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../../accounting/voucherCorrectionHelpers";
import { verifiedPriorSackCorrectionsTx } from "../retail-sack-custody/verifiedPriorSackCorrectionsTx";
import { reverseDispatchTripFinancialTx } from "../../factory/dispatchTripFinancialPostingReversal";
import { creditConsolidatedSackTripTx } from "./creditConsolidatedSackTripTx";
import { requireAuthorizedSackPairTx } from "../retail-sack-custody/factoryRetailSackPair";
import { SackCompanyAccessError } from "../sackCompanyPermissions";
import { hasCashRoleTx } from "../retail-sack-custody/factorySackSettlementEvidence";
import { lockSackReceiptNamespaceTx } from "../retail-sack-custody/retailSackReceiptReferenceGuard";
import {
  readFactorySackTripReconciliationTx,
  resolveFactorySackTripForIntakeTx,
} from "../readFactorySackTripReconciliation";
import { reverseSackReceiptTx, sackReversalEnabled } from "../reverse-external-pending-sack/reverseExternalPendingSack";

const positive = z.number().int().positive();
const source = z.object({
  factoryCompanyId: positive,
  retailCompanyId: positive,
  customerId: positive,
  supplierId: positive,
  orderId: positive,
  dispatchId: positive,
  financialId: positive,
  revision: positive,
  sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
});
export const reverseFactorySackTripSchema = z.strictObject({
  requestKey: z.string().uuid(),
  reviewFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  reason: z.string().trim().min(10).max(1000),
  confirmAllReceipts: z.literal(true),
  confirmFactoryReversal: z.literal(true),
});
const correctionType = "sack_trip_correction";
const digest = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
async function requireFinance(tx: DbTransaction, identity: z.infer<typeof source>, companyId: number) {
  const request = await requireAuthorizedSackPairTx(tx, identity);
  if (
    request.companyId !== companyId ||
    identity.retailCompanyId !== companyId ||
    !(await hasCashRoleTx(tx, identity, request.userId))
  )
    throw new SackCompanyAccessError(
      "Unrestricted Owner or Developer access and voucher permissions are required in both companies"
    );
  return request;
}

type Trip = Awaited<ReturnType<typeof readFactorySackTripReconciliationTx>>;
type ReviewedTrip = Awaited<ReturnType<typeof reviewTrip>>["review"];
type CorrectionContext = {
  tx: DbTransaction;
  companyId: number;
  review: ReviewedTrip;
  actor: { userId: string; username: string };
  correction: { id: number };
  input: z.infer<typeof reverseFactorySackTripSchema>;
};
type CorrectionRecord = ReviewedTrip["records"][number];
async function readTripReceipts(tx: DbTransaction, companyId: number, factoryCompanyId: number, trip: Trip) {
  await assertTransactionCompanyScope(tx, companyId);
  const records = resultRows<{
    reservationId: number;
    claimId: number;
    baleId: number;
    receiptId: number | null;
    version: number | null;
    status: string | null;
    voucherId: number | null;
    ineligible: boolean;
  }>(
    await tx.execute(sql`
    SELECT r.id AS "reservationId",(r.metadata->>'sourceClaimId')::int AS "claimId",(r.metadata->>'baleId')::int AS "baleId",
      i.id AS "receiptId",(i.metadata->>'version')::int AS version,i.metadata->>'status' AS status,
      (i.metadata->>'voucherId')::int AS "voucherId",EXISTS(SELECT 1 FROM jsonb_array_elements(i.metadata->'batches') b
      WHERE b->>'status' NOT IN ('available','receiving')) AS ineligible
    FROM retail_stock_operations r LEFT JOIN retail_stock_operations i ON i.company_id=r.company_id
      AND i.operation_type IN ('sack_intake_draft','pending_sack') AND i.metadata->>'reservationId'=r.id::text
      AND i.metadata->>'status'<>'discarded'
    WHERE r.company_id=${companyId} AND r.operation_type='sack_source_reservation'
      AND r.metadata->>'factoryCompanyId'=${String(factoryCompanyId)} AND r.metadata->>'financialId'=${String(trip.financialId)}
    ORDER BY r.id,i.id`)
  );
  return records;
}

function assertReceiptMembership(records: Awaited<ReturnType<typeof readTripReceipts>>, trip: Trip) {
  if (
    records.length !== trip.reservedCount ||
    new Set(records.map((r) => r.baleId)).size !== records.length ||
    records.some(
      (r) =>
        !trip.lines.some(
          (l) =>
            l.baleId === r.baleId &&
            l.status !== "unreserved" &&
            (l.receiptId === null
              ? r.receiptId === null || r.status === "draft"
              : l.receiptId === r.receiptId && l.voucherId === r.voucherId)
        )
    )
  )
    throw Error("Retail receipts and the Factory trip do not reconcile");
}

async function discardDraftReceipt({ tx, companyId, actor, correction }: CorrectionContext, r: CorrectionRecord) {
  const [unexpected] = resultRows(
    await tx.execute(sql`SELECT id FROM accounting_posting_requests WHERE company_id=${companyId}
            AND idempotency_key=${"retail-pending-sack:" + companyId + ":" + r.receiptId} LIMIT 1`)
  );
  if (unexpected) throw Error("Adopt this recorded invoice before reversing the trip");
  await tx.execute(sql`UPDATE retail_stock_operations SET metadata=metadata||jsonb_build_object('status','discarded','version',${Number(r.version) + 1}::int,
            'discardedVersion',${r.version}::int,'discardedBy',${actor.userId}::text,'discardedAt',now(),'tripCorrectionId',${correction.id}::int)
            WHERE company_id=${companyId} AND id=${r.receiptId}`);
}

async function reverseConfirmedReceipt(
  { tx, companyId, actor, correction, input, review }: CorrectionContext,
  r: CorrectionRecord,
  receiptId: number,
  allowedDebits: number[]
) {
  const id = review.identity;
  const result = await reverseSackReceiptTx(
    tx,
    companyId,
    receiptId,
    {
      expectedVersion: r.version,
      reason: input.reason,
      confirmSupplierCredit: true,
      confirmStockRemoval: true,
    },
    {
      actor,
      verifiedFactory: {
        factoryCompanyId: id.factoryCompanyId,
        reservationId: r.reservationId,
        allowedDebitVoucherIds: allowedDebits,
      },
    }
  );
  const voucherId = z
    .number()
    .int()
    .positive()
    .nullable()
    .parse(Reflect.get(result, "reversalVoucherId") ?? null);
  if (voucherId !== null) allowedDebits.push(voucherId);
  await tx.execute(sql`UPDATE retail_stock_operations SET metadata=metadata||jsonb_build_object('tripCorrectionId',${correction.id}::int)
            WHERE company_id=${companyId} AND id=${r.receiptId}`);
  return { receiptId, voucherId };
}

async function reverseRetailReceipts(ctx: CorrectionContext, allowedDebits: number[]) {
  const { tx, companyId, correction, review } = ctx,
    id = review.identity;
  const retailReversals = [];
  for (const r of review.records) {
    if (r.receiptId !== null) {
      if (r.status === "draft") await discardDraftReceipt(ctx, r);
      else retailReversals.push(await reverseConfirmedReceipt(ctx, r, r.receiptId, allowedDebits));
    }
    await archiveLink(tx, companyId, r.reservationId, "sack_source_reservation", correction.id);
    await archiveLink(tx, id.factoryCompanyId, r.claimId, "sack_factory_claim", correction.id);
    await assertTransactionCompanyScope(tx, companyId);
  }
  return retailReversals;
}

async function reverseFactoryCharges(
  { tx, companyId, actor, correction, input, review }: CorrectionContext,
  previous: Awaited<ReturnType<typeof verifiedPriorSackCorrectionsTx>>
) {
  const id = review.identity;
  await assertTransactionCompanyScope(tx, id.factoryCompanyId);
  const scope = {
    companyId: id.factoryCompanyId,
    orderId: id.orderId,
    dispatchId: id.dispatchId,
    ...actor,
  };
  const credit =
    review.factoryStatus === "CONSOLIDATED"
      ? await creditConsolidatedSackTripTx(tx, scope, {
          postingDate: review.factoryDate,
          reason: input.reason,
          expectedReceivable: review.factoryReceivable,
          retailCompanyId: companyId,
          correctionId: correction.id,
        })
      : null;
  const factoryVoucherIds = credit
    ? credit.voucherId === null
      ? []
      : [credit.voucherId]
    : (
        await reverseDispatchTripFinancialTx(tx, scope, { date: review.factoryDate, reason: input.reason }, [
          ...previous.factoryVoucherIds,
          ...review.payments.map((p) => p.factoryVoucherId),
        ])
      ).reversedVoucherIds;
  return { credit, factoryVoucherIds };
}

async function reviewTrip(tx: DbTransaction, companyId: number, sackId: number) {
  const pair = await resolveFactorySackTripForIntakeTx(tx, companyId, sackId);
  const trip = await readFactorySackTripReconciliationTx(tx, pair);
  const identity = source.parse({
    ...pair,
    financialId: trip.financialId,
    revision: trip.revision,
    sourceFingerprint: trip.sourceFingerprint,
  });
  const request = await requireFinance(tx, identity, companyId);
  await assertTransactionCompanyScope(tx, pair.factoryCompanyId);
  const [financial] = resultRows<{ status: string; postingDate: string }>(
    await tx.execute(sql`
    SELECT status,valuation_date::text AS "postingDate" FROM factory_dispatch_trip_financials WHERE company_id=${pair.factoryCompanyId}
    AND id=${trip.financialId} AND posting_revision=${trip.revision} FOR UPDATE`)
  );
  if (!financial) throw Error("The original Factory posting revision changed");
  const factoryDate = await companyBusinessDate(pair.factoryCompanyId, tx);
  const closed = await companyClosedThroughTx(tx, pair.factoryCompanyId);
  const blockers: string[] = [];
  if (!["POSTED", "CONSOLIDATED"].includes(financial.status))
    blockers.push("This Factory posting is no longer eligible for correction.");
  if (factoryDate < financial.postingDate || (closed && factoryDate <= closed))
    blockers.push("The current Factory posting date is unavailable.");
  if (trip.settlement.unallocatedPartyActivity) blockers.push("Reconcile unallocated counterparty activity first.");
  if (trip.settlement.payments.some((p) => !p.reversed))
    blockers.push("Reverse this dispatch's paired payments first.");
  const records = await readTripReceipts(tx, companyId, pair.factoryCompanyId, trip);
  assertReceiptMembership(records, trip);
  if (records.some((r) => r.ineligible))
    blockers.push(
      "Receive transfers and return sold pieces to stock first. Disposed pieces require a separate loss correction."
    );
  const review = {
    identity,
    totalBales: trip.totalBales,
    factoryReceivable: trip.expectedFactoryReceivable,
    retailPayable: trip.bookedRetailPayables,
    factoryStatus: financial.status,
    factoryDate,
    records,
    payments: trip.settlement.payments,
    blockers,
  };
  return { review: { ...review, reviewFingerprint: digest(review) }, request };
}
export async function previewFactorySackTripCorrection(companyId: number, sackId: number) {
  return db.transaction(async (tx) => (await reviewTrip(tx, companyId, sackId)).review);
}
export async function reverseFactorySackTrip(companyId: number, sackId: number, raw: unknown) {
  const input = reverseFactorySackTripSchema.parse(raw);
  if (!sackReversalEnabled()) throw Error("Financial sack reversals are disabled");
  const key = "sack-trip-correction:" + input.requestKey,
    requestHash = digest({ sackId, ...input });
  return db.transaction(async (tx) => {
    await assertTransactionCompanyScope(tx, companyId);
    await lockSackReceiptNamespaceTx(tx, companyId);
    const [prior] = await tx
      .select()
      .from(retailStockOperations)
      .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.idempotencyKey, key)))
      .limit(1)
      .for("update");
    if (prior) {
      if (prior.operationType !== correctionType || prior.metadata.requestHash !== requestHash)
        throw Error("Correction request conflicts with an earlier request");
      await requireFinance(tx, source.parse(prior.metadata.identity), companyId);
      return { correctionId: prior.id, replayed: true };
    }
    const { review, request } = await reviewTrip(tx, companyId, sackId);
    if (review.blockers.length) throw Error(review.blockers.join(" "));
    if (review.reviewFingerprint !== input.reviewFingerprint)
      throw Error("Trip changed. Review its receipts and stock again.");
    const id = review.identity,
      actor = { userId: request.userId, username: request.userId };
    const [correction] = await tx
      .insert(retailStockOperations)
      .values({
        companyId,
        operationType: correctionType,
        idempotencyKey: key,
        createdBy: actor.userId,
        referenceId: String(id.financialId),
        metadata: { identity: id, requestHash },
      })
      .returning({ id: retailStockOperations.id });
    const previous = await verifiedPriorSackCorrectionsTx(tx, id);
    const allowedDebits = [...previous.retailVoucherIds, ...review.payments.map((p) => p.retailVoucherId)];
    const ctx = { tx, companyId, actor, correction, input, review };
    const retailReversals = await reverseRetailReceipts(ctx, allowedDebits);
    const { credit, factoryVoucherIds } = await reverseFactoryCharges(ctx, previous);
    await assertTransactionCompanyScope(tx, companyId);
    await tx
      .update(retailStockOperations)
      .set({
        metadata: {
          identity: id,
          requestHash,
          reason: input.reason,
          review,
          retailReversals,
          factoryVoucherIds,
          factoryCreditOperationId: credit?.creditOperationId ?? null,
        },
      })
      .where(and(eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, correction.id)));
    return { correctionId: correction.id, replayed: false };
  });
}
async function archiveLink(tx: DbTransaction, companyId: number, rowId: number, type: string, correctionId: number) {
  await assertTransactionCompanyScope(tx, companyId);
  const archive =
    await tx.execute(sql`UPDATE retail_stock_operations SET operation_type=${type === "sack_factory_claim" ? "sack_claim_reversed" : "sack_reservation_reversed"},
    idempotency_key=${"sack-trip-history:" + rowId},metadata=metadata||jsonb_build_object('originalKey',idempotency_key,'tripCorrectionId',${correctionId}::int)
    WHERE company_id=${companyId} AND id=${rowId} AND operation_type=${type} RETURNING id`);
  if (archive.rows.length !== 1) throw Error("Source claim changed during trip correction");
}
