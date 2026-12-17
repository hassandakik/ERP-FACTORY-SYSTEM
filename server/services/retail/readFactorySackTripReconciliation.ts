import { and, eq, sql } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { lockSackReceiptNamespaceTx } from "./retail-sack-custody/retailSackReceiptReferenceGuard";
import { readFactorySackAllocationsTx } from "./retail-sack-custody/readFactorySackOrderChargesTx";
import { readSettlementEvidenceTx } from "./retail-sack-custody/factorySackSettlementEvidence";
import { assertOriginalSackReceiptAssetTx } from "./retail-sack-custody/assertSackPendingAssetTx";
import { resultRows } from "../../lib/queryResult";
import {
  id,
  factorySackTripReconciliationSchema,
  receiptSchema,
  type TripInput,
  type Claim,
  type Receipt,
  type Trip,
  type Row,
  readReconciliationSource,
  readClaims,
} from "./sackReconciliationClaims";
export { factorySackTripReconciliationSchema } from "./sackReconciliationClaims";
const money = (v: string) => new MoneyDecimal(v);

/** Resolve trip and counterparty from the selected company-owned intake.
 * Never accept arbitrary partner identifiers from the browser. */
export async function readFactorySackTripForIntake(companyId: number, sackId: number) {
  return db.transaction(async (tx) =>
    readFactorySackTripReconciliationTx(tx, await resolveFactorySackTripForIntakeTx(tx, companyId, sackId))
  );
}
export async function resolveFactorySackTripForIntakeTx(tx: DbTransaction, companyId: number, sackId: number) {
  await lockSackReceiptNamespaceTx(tx, companyId);
  await assertTransactionCompanyScope(tx, companyId);
  const [receipt] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, sackId),
        sql`${retailStockOperations.operationType} IN ('sack_intake_draft','pending_sack')`
      )
    )
    .limit(1);
  if (!receipt || receipt.metadata.sourceType !== "factory") throw Error("Factory-linked intake not found");
  const reservationId = id.parse(receipt.metadata.reservationId);
  const [reservation] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, companyId),
        eq(retailStockOperations.id, reservationId),
        eq(retailStockOperations.operationType, "sack_source_reservation")
      )
    )
    .limit(1);
  if (!reservation) throw Error("Factory reservation not found");
  const m = reservation.metadata;
  if (
    m.retailCompanyId !== companyId ||
    m.factoryCompanyId !== receipt.metadata.factoryCompanyId ||
    m.supplierId !== receipt.metadata.supplierId ||
    m.baleId !== receipt.metadata.baleId ||
    m.orderId !== receipt.metadata.orderId ||
    m.dispatchId !== receipt.metadata.dispatchId
  )
    throw Error("Intake source identity does not reconcile");
  return factorySackTripReconciliationSchema.parse({
    retailCompanyId: companyId,
    factoryCompanyId: m.factoryCompanyId,
    customerId: m.customerId,
    supplierId: m.supplierId,
    orderId: m.orderId,
    dispatchId: m.dispatchId,
  });
}

export async function readFactorySackTripReconciliation(raw: unknown) {
  return db.transaction((tx) => readFactorySackTripReconciliationTx(tx, raw));
}
type Allocation = Awaited<ReturnType<typeof readFactorySackAllocationsTx>>["lines"][number];
type LinkedClaim = { id: number; claim: Claim };

function matchesAllocation(value: Record<string, unknown>, line: Allocation) {
  const sameFingerprint = (value.orderChargeFingerprint ?? null) === (line.orderChargeFingerprint ?? null);
  return (
    sameFingerprint &&
    money(String(value.goodsCost)).eq(line.goodsCost) &&
    money(String(value.payableCost ?? value.goodsCost)).eq(line.payableCost) &&
    money(String(value.billableChargeCost ?? "0")).eq(line.billableChargeCost) &&
    money(String(value.discountCost ?? "0")).eq(line.discountCost)
  );
}

function matchesReservation(data: Row["metadata"], trip: Trip, linked: LinkedClaim, line: Allocation) {
  const { input, source, mappingId } = trip,
    { id: claimId, claim } = linked;
  const claimFields = [
    "receivingLocationId",
    "baleReference",
    "sourceScanId",
    "orderId",
    "dispatchId",
    "financialId",
    "revision",
    "customerId",
  ] as const;
  const partyFields = ["supplierId", "factoryCompanyId", "retailCompanyId"] as const;
  return (
    data.sourceClaimId === claimId &&
    data.mappingId === mappingId &&
    data.baleId === line.baleId &&
    data.sourceFingerprint === source.sourceFingerprint &&
    claimFields.every((key) => data[key] === claim[key]) &&
    partyFields.every((key) => data[key] === input[key]) &&
    matchesAllocation(data, line)
  );
}

async function readLinkedReservation(trip: Trip, linked: LinkedClaim, line: Allocation) {
  const { tx, input } = trip,
    { claim } = linked;
  if (!matchesAllocation(claim, line)) throw Error("Stored Factory allocation does not reconcile to frozen trip");
  const [reservation] = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, input.retailCompanyId),
        eq(retailStockOperations.id, claim.destinationReservationId),
        eq(retailStockOperations.operationType, "sack_source_reservation")
      )
    )
    .limit(1)
    .for("update");

  if (!reservation || !matchesReservation(reservation.metadata, trip, linked, line))
    throw Error("Reciprocal Retail reservation does not reconcile");
  return reservation;
}

async function requireSingleReceipt(tx: DbTransaction, input: TripInput, reservationId: number) {
  const receipts = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, input.retailCompanyId),
        sql`(${retailStockOperations.operationType}='pending_sack' OR
         (${retailStockOperations.operationType}='sack_intake_draft' AND ${retailStockOperations.metadata}->>'status'='awaiting_receipt'))`,
        sql`${retailStockOperations.metadata}->>'reservationId'=${String(reservationId)}`
      )
    )
    .limit(2)
    .for("update");
  if (!receipts.length) return null;
  if (receipts.length !== 1) throw Error("Duplicate Retail receipts for Factory bale");
  return receipts[0];
}

function matchesReceipt(meta: Receipt, trip: Trip, claim: Claim, line: Allocation) {
  const { input, source } = trip;
  const party = ["factoryCompanyId", "supplierId"] as const;
  const posting = ["financialId", "revision", "sourceFingerprint"] as const;
  return (
    party.every((key) => meta[key] === input[key]) &&
    posting.every((key) => meta[key] === source[key]) &&
    meta.locationId === claim.receivingLocationId &&
    meta.baleId === line.baleId &&
    meta.sackReference === claim.baleReference &&
    money(meta.baseTotal).eq(line.payableCost)
  );
}

async function verifyReceipt(trip: Trip, record: Row, claim: Claim, line: Allocation, voucherIds: Set<number>) {
  const meta = receiptSchema.parse(record.metadata);
  if (
    (meta.status === "awaiting_receipt") !== (record.operationType === "sack_intake_draft") ||
    !matchesReceipt(meta, trip, claim, line) ||
    (meta.voucherId !== null && voucherIds.has(meta.voucherId))
  ) {
    throw Error("Retail receipt identity or original payable disagrees with Factory allocation");
  }
  await assertOriginalSackReceiptAssetTx(trip.tx, trip.input.retailCompanyId, record.id, meta);
  if (meta.voucherId !== null) voucherIds.add(meta.voucherId);
  return meta;
}

async function readReceiptLines(trip: Trip, allocations: Allocation[], byBale: Map<number, LinkedClaim>) {
  const { tx, input } = trip;
  await assertTransactionCompanyScope(tx, input.retailCompanyId);
  let confirmed = money("0"),
    prebooked = money("0"),
    confirmedCount = 0,
    reservedCount = 0;
  const lines = [];
  const voucherIds = new Set<number>();
  for (const line of allocations) {
    const linked = byBale.get(line.baleId);
    if (!linked) {
      lines.push({ ...line, status: "unreserved" as const, receiptId: null, voucherId: null });
      continue;
    }

    const reservation = await readLinkedReservation(trip, linked, line);
    reservedCount++;
    const record = await requireSingleReceipt(tx, input, reservation.id);
    if (!record) {
      lines.push({ ...line, status: "reserved" as const, receiptId: null, voucherId: null });
      continue;
    }

    const meta = await verifyReceipt(trip, record, linked.claim, line, voucherIds);
    if (meta.status === "awaiting_receipt") prebooked = prebooked.plus(meta.baseTotal);
    else {
      confirmed = confirmed.plus(meta.baseTotal);
      confirmedCount++;
    }
    lines.push({
      ...line,
      status: meta.status === "awaiting_receipt" ? ("awaiting_receipt" as const) : ("confirmed" as const),
      receiptId: record.id,
      voucherId: meta.voucherId,
      invoiceDate: meta.invoiceDate,
    });
  }
  return { lines, confirmed, prebooked, confirmedCount, reservedCount };
}

export async function readFactorySackTripReconciliationTx(tx: DbTransaction, raw: unknown) {
  const input = factorySackTripReconciliationSchema.parse(raw);

  const trip = await readReconciliationSource(tx, input);
  const { allocations, expectedReceivable, request, source } = trip;
  const claims = await readClaims(trip);
  const { lines, confirmed, prebooked, confirmedCount, reservedCount } = await readReceiptLines(
    trip,
    allocations,
    claims
  );
  const expected = money(expectedReceivable),
    booked = confirmed.plus(prebooked),
    unreceived = expected.minus(confirmed);
  if (expected.lt(booked)) throw Error("Confirmed Retail payables exceed posted Factory receivable");
  // Separate gross receipt proof from whole-party settlement. Existing
  // unrelated or unallocated credits/debits cannot be matched automatically.
  const [supplier] = resultRows(
    await tx.execute(sql`
     SELECT opening_balance::text AS opening FROM suppliers WHERE company_id=${input.retailCompanyId} AND id=${input.supplierId}
   `)
  );
  const [partyTotals] = resultRows(
    await tx.execute(sql`
     SELECT COALESCE(SUM(ve.credit_amount),0)::text AS credit,COALESCE(SUM(ve.debit_amount),0)::text AS debit
     FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id AND v.company_id=ve.company_id
     WHERE v.company_id=${input.retailCompanyId} AND ve.supplier_id=${input.supplierId}
       AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,FALSE)
   `)
  );
  const cash = await readSettlementEvidenceTx(
    tx,
    {
      ...input,
      financialId: source.financialId,
      revision: source.revision,
      sourceFingerprint: source.sourceFingerprint,
    },
    lines,
    { expected: expected.toFixed(2), booked: booked.toFixed(2), userId: request.userId }
  );
  await assertTransactionCompanyScope(tx, request.companyId);
  return {
    financialId: source.financialId,
    revision: source.revision,
    sourceFingerprint: source.sourceFingerprint,
    expectedFactoryReceivable: expected.toFixed(2),
    confirmedRetailPayables: confirmed.toFixed(2),
    unreceivedValue: unreceived.toFixed(2),
    totalBales: allocations.length,
    reservedCount,
    confirmedCount,
    allReceiptsReconciled: confirmedCount === allocations.length && unreceived.isZero(),
    supplierOpeningBalance: String(supplier?.opening ?? "0"),
    supplierGrossCredit: String(partyTotals?.credit ?? "0"),
    supplierGrossDebit: String(partyTotals?.debit ?? "0"),
    prebookedRetailPayables: prebooked.toFixed(2),
    bookedRetailPayables: booked.toFixed(2),
    ...cash,
    lines,
  };
}
