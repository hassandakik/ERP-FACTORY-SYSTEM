import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { DbTransaction } from "../../../db";
import { MoneyDecimal } from "../../../lib/money";
import { resultRows } from "../../../lib/queryResult";
import type { PostedTripPoSource } from "../../../routes/factory/customer-orders/loading-dispatch-po-export-model/loadingDispatchPoExportModel";
import type { TripPoScope } from "../../../routes/factory/customer-orders/loadingDispatchPoExportData";
import { allocateFactorySackOrderCharge, allocateFactorySackTrip } from "./allocateFactorySackTrip.mjs";
import { defined } from "@shared/defined";

const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const money = z.string().regex(/^\d{1,14}(?:\.\d{1,2}0*)?$/);
const detailsSchema = z.object({
  version: z.literal(1),
  invoiceNumber: z.string().min(1),
  customerReceivableReposted: z.literal(false),
  finalInvoiceTotal: money,
  goodsSubtotal: money,
  tripCustomerTotal: money,
  originalOrderCharges: money,
  shippedBales: id,
  originalChargeVoucherIds: z.array(id),
  trips: z.array(z.object({ dispatchId: id, postedBales: id, customerTotal: money })),
});
const dec = (v: unknown) => new MoneyDecimal(money.parse(String(v)));
const sum = (xs: string[]) => xs.reduce((a, b) => a.plus(b), new MoneyDecimal(0));

type ChargeEvidence = Awaited<ReturnType<typeof readOrderChargeEvidence>>;
type InvoiceDetails = z.infer<typeof detailsSchema>;
type DbRow = Record<string, unknown>;
type SignedBales = Awaited<ReturnType<typeof readSignedBales>>;
type TripAllocation = ReturnType<typeof allocateFactorySackTrip>;
async function readOrderChargeEvidence(tx: DbTransaction, scope: TripPoScope) {
  const rows = resultRows(
    await tx.execute(sql`
   SELECT c.id,c.voucher_id AS "voucherId",c.ledger_account_id AS "ledgerId",c.amount::text
     FROM customer_order_charges c JOIN customer_orders o ON o.id=c.order_id
     WHERE o.company_id=${scope.companyId} AND c.order_id=${scope.orderId} ORDER BY c.id
 `)
  );
  const total = sum(rows.map((r) => dec(r.amount).toFixed(2)));
  const [signed] = resultRows(
    await tx.execute(sql`
   SELECT s.reconciliation_fingerprint AS "fingerprint",s.finalization_details AS details,
          s.invoice_number AS invoice,o.invoice_number AS "orderInvoice",o.customer_id AS customer,
          o.grand_total::text AS "orderTotal"
   FROM factory_dispatch_order_consolidations s JOIN customer_orders o ON o.id=s.order_id AND o.company_id=s.company_id
   WHERE s.company_id=${scope.companyId} AND s.order_id=${scope.orderId} AND s.status='FINALIZED' AND o.status='FINALIZED'
 `)
  );
  return { rows, total, signed };
}

function verifySignedChargeAmounts({ signed, total }: ChargeEvidence) {
  const details = detailsSchema.parse(signed.details),
    customer = id.parse(signed.customer);
  if (
    !/^[a-f0-9]{64}$/.test(String(signed.fingerprint)) ||
    signed.invoice !== signed.orderInvoice ||
    signed.invoice !== details.invoiceNumber ||
    !total.eq(details.originalOrderCharges) ||
    !dec(signed.orderTotal).eq(details.finalInvoiceTotal) ||
    !total.plus(details.tripCustomerTotal).eq(details.finalInvoiceTotal)
  )
    throw Error("Finalized order charge amounts do not match the original invoice");
  return { details, customer };
}

function verifyOriginalVoucherIds(positive: DbRow[], details: InvoiceDetails) {
  const activeVouchers = positive.map((c) => id.parse(c.voucherId));
  if (
    new Set(activeVouchers).size !== positive.length ||
    details.originalChargeVoucherIds.length !== positive.length ||
    new Set(details.originalChargeVoucherIds).size !== positive.length ||
    details.originalChargeVoucherIds.some((v) => !activeVouchers.includes(v))
  )
    throw Error("Original order charge voucher identities changed");
}

async function verifyOriginalChargeJournals(
  tx: DbTransaction,
  scope: TripPoScope,
  customer: number,
  positive: DbRow[]
) {
  // The Factory consolidation records exact original voucher IDs, including
  // older pre-posted vouchers. Verify their live customer/account sides.
  if (!positive.length) return;
  const expected = positive.map((charge) => ({
    voucher: id.parse(charge.voucherId),
    ledger: id.parse(charge.ledgerId),
    amount: String(charge.amount),
  }));
  const journals = resultRows(
    await tx.execute(sql`
     SELECT v.id FROM jsonb_to_recordset(${JSON.stringify(expected)}::jsonb) AS c(voucher int, ledger int, amount numeric)
     JOIN vouchers v ON v.id=c.voucher AND v.company_id=${scope.companyId}
     JOIN voucher_entries e ON e.company_id=v.company_id AND e.voucher_id=v.id
     WHERE v.deleted_at IS NULL AND NOT COALESCE(v.optional,FALSE) AND v.reversal_of_voucher_id IS NULL
       AND v.currency='USD' AND v.total_amount=c.amount
       AND NOT EXISTS (SELECT 1 FROM vouchers rv WHERE rv.company_id=v.company_id AND rv.reversal_of_voucher_id=v.id
         AND rv.deleted_at IS NULL AND NOT COALESCE(rv.optional,FALSE))
     GROUP BY v.id HAVING COUNT(*)=2
       AND COUNT(*) FILTER(WHERE e.customer_id=${customer} AND e.debit_amount=c.amount AND e.credit_amount=0)=1
       AND COUNT(*) FILTER(WHERE e.customer_id IS NULL AND e.ledger_account_id=c.ledger AND e.debit_amount=0 AND e.credit_amount=c.amount)=1
   `)
  );
  if (journals.length !== positive.length)
    throw Error("A finalized order charge has no matching live original customer journal");
}

async function readSignedBales(tx: DbTransaction, scope: TripPoScope) {
  const raw = resultRows(
    await tx.execute(sql`
    SELECT b.bale_id AS id,b.line_total::text AS goods,f.dispatch_id AS trip,f.customer_total::text AS "tripTotal"
    FROM factory_dispatch_trip_financials f JOIN factory_dispatch_trip_financial_bales b ON b.financial_id=f.id
      AND b.company_id=f.company_id AND b.order_id=f.order_id AND b.dispatch_id=f.dispatch_id AND b.snapshot_revision=f.snapshot_revision
    WHERE f.company_id=${scope.companyId} AND f.order_id=${scope.orderId} AND f.status='CONSOLIDATED'
    ORDER BY b.bale_id
 `)
  );
  const bales = raw.map((r) => ({
    baleId: id.parse(r.id),
    lineTotal: dec(r.goods).toFixed(2),
    trip: id.parse(r.trip),
    tripTotal: dec(r.tripTotal).toFixed(2),
  }));
  return bales;
}

function indexTripBales(bales: SignedBales) {
  const tripSets = new Map<number, { count: number; total: string }>();
  for (const b of bales) {
    const t = tripSets.get(b.trip);
    if (t && t.total !== b.tripTotal) throw Error("Order charge allocation trip evidence changed");
    tripSets.set(b.trip, { count: (t?.count ?? 0) + 1, total: b.tripTotal });
  }
  return tripSets;
}

function checkSignedBalePopulation(
  scope: TripPoScope,
  bales: SignedBales,
  details: InvoiceDetails,
  original: TripAllocation
) {
  const tripSets = indexTripBales(bales);
  if (
    bales.length !== details.shippedBales ||
    !sum(bales.map((b) => b.lineTotal)).eq(details.goodsSubtotal) ||
    new Set(details.trips.map((t) => t.dispatchId)).size !== details.trips.length ||
    tripSets.size !== details.trips.length ||
    details.trips.some(
      (t) =>
        tripSets.get(t.dispatchId)?.count !== t.postedBales ||
        !dec(t.customerTotal).eq(defined(tripSets.get(t.dispatchId), "trip set").total)
    ) ||
    !sum(details.trips.map((t) => t.customerTotal)).eq(details.tripCustomerTotal) ||
    tripSets.get(scope.dispatchId)?.count !== original.length
  )
    throw Error("Order charge allocation does not cover the full signed bale population");
}

function allocateSignedOrderCharges(
  scope: TripPoScope,
  bales: SignedBales,
  positive: DbRow[],
  original: TripAllocation,
  signed: DbRow
) {
  // Allocate each original journal independently so a later credit can use
  // the exact original charge account even on orders with several charges.
  const individual = positive.map((c) => ({
    id: id.parse(c.id),
    voucherId: id.parse(c.voucherId),
    ledgerId: id.parse(c.ledgerId),
    shares: allocateFactorySackOrderCharge(dec(c.amount).toFixed(2), bales),
  }));
  const shares = new Map(
    bales.map((b) => [
      b.baleId,
      sum(individual.map((c) => defined(c.shares.get(b.baleId), `charge share for bale ${b.baleId}`))).toFixed(2),
    ])
  );
  const orderChargeJournals = individual.map((c) => ({
    id: c.id,
    voucherId: c.voucherId,
    ledgerId: c.ledgerId,
    tripShare: sum(
      bales
        .filter((b) => b.trip === scope.dispatchId)
        .map((b) => defined(c.shares.get(b.baleId), `charge share for bale ${b.baleId}`))
    ).toFixed(2),
  }));
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        scope.companyId,
        scope.orderId,
        signed.fingerprint,
        positive.map((c) => [id.parse(c.id), id.parse(c.voucherId), id.parse(c.ledgerId), dec(c.amount).toFixed(2)]),
        bales.map((b) => [b.trip, b.baleId, b.lineTotal]),
      ])
    )
    .digest("hex");
  const currentTrip = new Set(bales.filter((b) => b.trip === scope.dispatchId).map((b) => b.baleId));
  const lines = original.map((line) => {
    const share = shares.get(line.baleId);
    if (share === undefined || !currentTrip.has(line.baleId))
      throw Error("Bale not found in signed order charge allocation");
    return {
      ...line,
      orderChargeCost: share,
      orderChargeFingerprint: fingerprint,
      billableChargeCost: dec(line.billableChargeCost).plus(share).toFixed(2),
      payableCost: dec(line.payableCost).plus(share).toFixed(2),
    };
  });
  return { lines, expectedReceivable: sum(lines.map((l) => l.payableCost)).toFixed(2), orderChargeJournals };
}

/** The original loading charge becomes a payable only after the Factory's
 * signed combined invoice proves both the full order population and the
 * additional customer journal. Never spread estimates or reprice old receipts. */
export async function readFactorySackAllocationsTx(tx: DbTransaction, scope: TripPoScope, source: PostedTripPoSource) {
  const original = allocateFactorySackTrip(source);
  const evidence = await readOrderChargeEvidence(tx, scope),
    { rows, total, signed } = evidence;
  const empty = () => ({
    lines: original.map((line) => ({
      ...line,
      orderChargeCost: "0.00",
      orderChargeFingerprint: null as string | null,
    })),
    expectedReceivable: source.customerTotal,
    orderChargeJournals: [] as { id: number; voucherId: number; ledgerId: number; tripShare: string }[],
  });
  // Even a now-empty charge table must agree with finalized evidence.
  if (total.isZero() && (!signed || dec((signed.details as Record<string, unknown>)?.originalOrderCharges).isZero()))
    return empty();
  if (!signed || source.status !== "CONSOLIDATED")
    throw Error("Finalize the combined Factory invoice before reserving sacks with separate order charges");

  const { details, customer } = verifySignedChargeAmounts(evidence);
  const positive = rows.filter((row) => dec(row.amount).gt(0));

  verifyOriginalVoucherIds(positive, details);
  await verifyOriginalChargeJournals(tx, scope, customer, positive);
  const bales = await readSignedBales(tx, scope);
  checkSignedBalePopulation(scope, bales, details, original);
  return allocateSignedOrderCharges(scope, bales, positive, original, signed);
}
