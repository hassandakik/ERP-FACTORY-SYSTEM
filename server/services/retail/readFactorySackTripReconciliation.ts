import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { retailStockOperations } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import {
  requireAuthorizedSackPairTx,
  validateSackPairOwnershipTx,
  loadFactoryRetailSackPairTx,
  factoryRetailPairSchema,
} from "./retail-sack-custody/factoryRetailSackPair";
import { lockSackReceiptNamespaceTx } from "./retail-sack-custody/retailSackReceiptReferenceGuard";
import { readFactorySackSourceTx } from "./retail-sack-custody/readFactorySackSourceTx";
import { loadPostedTripPoSourceTx } from "../../routes/factory/customer-orders/loadingDispatchPoExportData";
import { readFactorySackAllocationsTx } from "./retail-sack-custody/readFactorySackOrderChargesTx";
import { readSettlementEvidenceTx } from "./retail-sack-custody/factorySackSettlementEvidence";
import { assertOriginalSackReceiptAssetTx } from "./retail-sack-custody/assertSackPendingAssetTx";
import { resultRows } from "../../lib/queryResult";

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const amount = z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/);
export const factorySackTripReconciliationSchema = factoryRetailPairSchema.extend({ orderId: id, dispatchId: id });
const claimSchema = z.object({
  factoryCompanyId: id,
  retailCompanyId: id,
  customerId: id,
  supplierId: id,
  receivingLocationId: id,
  orderId: id,
  dispatchId: id,
  financialId: id,
  revision: id,
  baleId: id,
  baleReference: z.string().min(1),
  sourceFingerprint: z.string(),
  sourceScanId: z.string(),
  goodsCost: amount,
  payableCost: amount.optional(),
  billableChargeCost: amount.optional(),
  discountCost: amount.optional(),
  orderChargeFingerprint: z.string().nullable().optional(),
  mappingId: id,
  destinationReservationId: id,
});
const receiptSchema = z.object({
  receiptKind: z.literal("factory"),
  status: z.enum(["pending", "submitted", "awaiting_receipt"]),
  accountingStatus: z.literal("posted"),
  reservationId: id,
  factoryCompanyId: id,
  supplierId: id,
  locationId: id,
  baleId: id,
  financialId: id,
  revision: id,
  sourceFingerprint: z.string(),
  sackReference: z.string(),
  baseTotal: amount,
  voucherId: id.nullable(),
  pendingAccountId: id.nullable(),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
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

type TripInput = z.infer<typeof factorySackTripReconciliationSchema>;
type Source = Awaited<ReturnType<typeof loadPostedTripPoSourceTx>>;
type Allocation = Awaited<ReturnType<typeof readFactorySackAllocationsTx>>["lines"][number];
type Claim = z.infer<typeof claimSchema>;
type LinkedClaim = { id: number; claim: Claim };
type Receipt = z.infer<typeof receiptSchema>;
type Trip = { tx: DbTransaction; input: TripInput; source: Source; mappingId: number };
type Row = typeof retailStockOperations.$inferSelect;
async function readReconciliationSource(tx: DbTransaction, input: TripInput) {
  const request = await requireAuthorizedSackPairTx(tx, input, ["fld_cost_price", "mod_accounting"]);
  await validateSackPairOwnershipTx(tx, input);
  await lockSackReceiptNamespaceTx(tx, input.retailCompanyId);
  const mappingId = await loadFactoryRetailSackPairTx(tx, input);
  await assertTransactionCompanyScope(tx, input.factoryCompanyId);
  const scope = {
    companyId: input.factoryCompanyId,
    orderId: input.orderId,
    dispatchId: input.dispatchId,
    userId: request.userId,
    username: request.userId,
  };
  const source = await loadPostedTripPoSourceTx(tx, scope, true);
  const { lines: allocations, expectedReceivable } = await readFactorySackAllocationsTx(tx, scope, source);
  const verified = await readFactorySackSourceTx(tx, scope, allocations[0].baleId);
  if (verified.customerId !== input.customerId) throw Error("Factory trip belongs to another customer");
  const frozen = resultRows(
    await tx.execute(sql`
      SELECT bale_id AS "baleId",bale_reference AS "reference",source_scan_id::text AS "scanId"
      FROM factory_dispatch_trip_financial_bales
      WHERE company_id=${input.factoryCompanyId} AND financial_id=${source.financialId}
        AND order_id=${input.orderId} AND dispatch_id=${input.dispatchId} AND snapshot_revision=${source.revision}
   `)
  );
  const physical = new Map(frozen.map((row) => [Number(row.baleId), row]));
  if (physical.size !== allocations.length || frozen.length !== physical.size)
    throw Error("Frozen physical trip membership does not reconcile");
  return { tx, input, source, mappingId, physical, allocations, expectedReceivable, request };
}

function matchesPartyAndTrip(claim: Claim, input: TripInput, source: Source) {
  const party = ["factoryCompanyId", "retailCompanyId", "customerId", "supplierId", "orderId", "dispatchId"] as const;
  const posting = ["financialId", "revision", "sourceFingerprint"] as const;
  return party.every((key) => claim[key] === input[key]) && posting.every((key) => claim[key] === source[key]);
}

async function readClaims({
  tx,
  input,
  source,
  mappingId,
  physical,
  allocations,
}: Awaited<ReturnType<typeof readReconciliationSource>>) {
  const claims = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, input.factoryCompanyId),
        eq(retailStockOperations.operationType, "sack_factory_claim"),
        eq(retailStockOperations.referenceId, String(source.financialId))
      )
    )
    .orderBy(retailStockOperations.id)
    .for("update");
  const byBale = new Map<number, { id: number; claim: z.infer<typeof claimSchema> }>();
  for (const record of claims) {
    const claim = claimSchema.parse(record.metadata);
    const bale = physical.get(claim.baleId);
    if (
      !bale ||
      bale.reference !== claim.baleReference ||
      bale.scanId !== claim.sourceScanId ||
      !matchesPartyAndTrip(claim, input, source) ||
      claim.mappingId !== mappingId ||
      !allocations.some((line) => line.baleId === claim.baleId) ||
      byBale.has(claim.baleId)
    )
      throw Error("Factory trip claim ownership or frozen identity does not reconcile");
    byBale.set(claim.baleId, { id: record.id, claim });
  }
  return byBale;
}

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
