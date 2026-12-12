import { sql } from "drizzle-orm";
import { z } from "zod";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { verifiedRetiredFactorySack } from "./verifiedRetiredFactorySack";
import { verifiedCommercialCreditsTx } from "./factorySackCommercialCreditEvidence";
import {
  positiveId,
  settlementIdentity,
  assertSameTrip,
  paymentEvidence,
  reversalEvidence,
  paymentLeg,
  type TripIdentity,
} from "../factorySackPaymentContracts";
import { assertCashLeg } from "./factorySackPaymentJournals";

const completed = z.object({
  identity: z.object(settlementIdentity),
  factoryVoucherIds: z.array(positiveId),
  retailReversals: z.array(z.object({ receiptId: positiveId, voucherId: positiveId.nullable() })),
  review: z.object({ payments: z.array(z.object({ paymentId: positiveId })) }),
});
type Correction = z.infer<typeof completed>;
type PartyVouchers = { factory: Set<number>; retail: Set<number> };
async function collectRetailReversals(
  tx: DbTransaction,
  trip: TripIdentity,
  old: Correction,
  correctionId: unknown,
  retail: Set<number>
) {
  await assertTransactionCompanyScope(tx, trip.retailCompanyId);
  const expected = old.retailReversals.filter(
    (row): row is { receiptId: number; voucherId: number } => row.voucherId !== null
  );
  if (!expected.length) return;
  const missing = resultRows(
    await tx.execute(sql`SELECT e."receiptId" FROM jsonb_to_recordset(${JSON.stringify(expected)}::jsonb)
     AS e("receiptId" int, "voucherId" int)
     WHERE NOT EXISTS(SELECT 1 FROM retail_stock_operations receipt WHERE receipt.company_id=${trip.retailCompanyId}
     AND receipt.id=e."receiptId" AND receipt.metadata->>'tripCorrectionId'=${String(correctionId)} AND receipt.metadata->>'reversalVoucherId'=e."voucherId"::text
     AND ${verifiedRetiredFactorySack(trip.retailCompanyId, sql`receipt.id`)}) LIMIT 1`)
  );
  if (missing.length) throw Error("Prior Retail invoice reversal evidence is inconsistent");
  for (const row of expected) retail.add(row.voucherId);
}

async function readReversedCashPayments(tx: DbTransaction, trip: TripIdentity, paymentIds: number[]) {
  await assertTransactionCompanyScope(tx, trip.retailCompanyId);
  const rows = resultRows<{ id: number; original: unknown; reversal: unknown; matches: number }>(
    await tx.execute(sql`SELECT p.id,p.metadata AS original,r.metadata AS reversal, (COUNT(*) OVER (PARTITION BY p.id))::int AS matches
     FROM retail_stock_operations p JOIN retail_stock_operations r ON r.company_id=p.company_id AND r.operation_type='sack_cash_reversal'
      AND r.metadata->>'paymentId'=p.id::text WHERE p.company_id=${trip.retailCompanyId} AND p.operation_type='sack_cash_payment'
      AND p.id IN (SELECT value::int FROM jsonb_array_elements_text(${JSON.stringify(paymentIds)}::jsonb))`)
  );
  return new Map(rows.filter((row) => row.matches === 1).map((row) => [row.id, row]));
}

async function collectReversedPayments(
  tx: DbTransaction,
  trip: TripIdentity,
  old: Correction,
  { factory, retail }: PartyVouchers
) {
  if (!old.review.payments.length) return;
  const i = old.identity;
  const payments = await readReversedCashPayments(
    tx,
    trip,
    old.review.payments.map((p) => p.paymentId)
  );
  for (const p of old.review.payments) {
    const cash = payments.get(p.paymentId);
    if (!cash) throw Error("Prior corrected invoice contains a payment without its exact cash reversal");
    const m = paymentEvidence.parse(cash.original),
      r = reversalEvidence.parse(cash.reversal);
    assertSameTrip(m, i);
    assertSameTrip(r, i);
    for (const side of ["factory", "retail"] as const) {
      const leg = paymentLeg(m, p.paymentId, side),
        v = side === "factory" ? m.factoryVoucherId : m.retailVoucherId,
        rv = side === "factory" ? r.factoryVoucherId : r.retailVoucherId;
      await assertCashLeg(tx, leg, { voucherId: v, date: m.paymentDate, reversalOf: null, expectedReversal: rv });
      await assertCashLeg(tx, leg, { voucherId: rv, date: r.reversalDate, reversalOf: v, expectedReversal: null });
      (side === "factory" ? factory : retail).add(v);
    }
  }
}

async function collectFactoryReversals(tx: DbTransaction, trip: TripIdentity, old: Correction, factory: Set<number>) {
  const i = old.identity;
  await assertTransactionCompanyScope(tx, trip.factoryCompanyId);
  const pending = old.factoryVoucherIds.filter((id) => !factory.has(id));
  if (!pending.length) return;
  const mirrors = resultRows<{ id: number }>(
    await tx.execute(sql`
    SELECT v.id FROM factory_dispatch_trip_postings orig
    JOIN factory_dispatch_trip_postings undo ON undo.company_id=orig.company_id AND undo.reverses_posting_id=orig.id AND undo.kind='REVERSAL'
    JOIN vouchers v ON v.company_id=orig.company_id AND undo.voucher_ids @> jsonb_build_array(v.id)
    JOIN vouchers o ON o.company_id=orig.company_id AND orig.voucher_ids @> jsonb_build_array(o.id)
    JOIN accounting_posting_requests apr ON apr.company_id=v.company_id AND apr.voucher_id=v.id
    WHERE orig.company_id=${i.factoryCompanyId} AND orig.kind='POST' AND orig.financial_id=${i.financialId}
     AND orig.order_id=${i.orderId} AND orig.dispatch_id=${i.dispatchId} AND orig.posting_revision=${i.revision}
     AND orig.source_fingerprint=${i.sourceFingerprint} AND undo.source_fingerprint=orig.source_fingerprint
     AND undo.order_id=orig.order_id AND undo.dispatch_id=orig.dispatch_id AND undo.financial_id=orig.financial_id AND undo.posting_revision=orig.posting_revision
     AND o.deleted_at IS NULL AND v.deleted_at IS NULL AND NOT COALESCE(o.optional,FALSE) AND NOT COALESCE(v.optional,FALSE)
     AND v.id IN (SELECT value::int FROM jsonb_array_elements_text(${JSON.stringify(pending)}::jsonb))
     AND v.source_module='FACTORY' AND o.source_module='FACTORY' AND v.posted_by_engine AND o.posted_by_engine
     AND apr.source_type='factory-dispatch-trip-reversal' AND apr.source_id=${i.financialId + ":" + i.revision + ":"}||o.id::text||':reversal'
     AND apr.idempotency_key='infra:'||apr.source_type||':'||apr.source_id
     AND v.voucher_number=${"FDTR-REV-" + i.factoryCompanyId + "-" + i.dispatchId + "-" + i.revision + "-"}||o.id::text
     AND v.total_amount=o.total_amount AND v.currency='USD' AND o.currency='USD'
     AND NOT EXISTS(SELECT 1 FROM vouchers again WHERE again.company_id=v.company_id AND again.reversal_of_voucher_id=v.id
                  AND again.deleted_at IS NULL AND NOT COALESCE(again.optional,FALSE))
     AND NOT EXISTS(SELECT 1 FROM (
       SELECT e.ledger_account_id,e.customer_id,e.supplier_id,e.bank_account_id,e.factory_supplier_id,e.fixed_asset_id,e.employee_id,
        SUM(e.debit_amount-e.credit_amount) AS net FROM voucher_entries e WHERE e.company_id=v.company_id AND e.voucher_id IN (v.id,o.id)
       GROUP BY e.ledger_account_id,e.customer_id,e.supplier_id,e.bank_account_id,e.factory_supplier_id,e.fixed_asset_id,e.employee_id
       HAVING SUM(e.debit_amount-e.credit_amount)<>0) mismatch)
   `)
  );
  const verified = new Set(mirrors.map((row) => row.id));
  if (pending.some((id) => !verified.has(id)))
    throw Error("Prior Factory correcting voucher does not match its original dispatch posting");
  for (const id of pending) factory.add(id);
}

/** The history of a corrected invoice is necessary to explain party credits
 * when a later dispatch for the same pair is paid or corrected. Each returned
 * voucher belongs to an explicit, completed two-company correction. */
export async function verifiedPriorSackCorrectionsTx(tx: DbTransaction, trip: TripIdentity) {
  const factory = new Set(await verifiedCommercialCreditsTx(tx, trip)),
    retail = new Set<number>();
  await assertTransactionCompanyScope(tx, trip.retailCompanyId);
  const corrections = resultRows(
    await tx.execute(sql`
   SELECT id,metadata FROM retail_stock_operations WHERE company_id=${trip.retailCompanyId}
    AND operation_type='sack_trip_correction' AND metadata->'identity'->>'factoryCompanyId'=${String(trip.factoryCompanyId)}
    AND metadata->'identity'->>'customerId'=${String(trip.customerId)} AND metadata->'identity'->>'supplierId'=${String(trip.supplierId)}
    AND jsonb_typeof(metadata->'factoryVoucherIds')='array'`)
  );
  for (const row of corrections) {
    const old = completed.parse(row.metadata),
      i = old.identity;
    if (i.retailCompanyId !== trip.retailCompanyId) throw Error("Prior correction company does not match its invoice");
    await collectRetailReversals(tx, trip, old, row.id, retail);
    await collectReversedPayments(tx, trip, old, { factory, retail });
    await collectFactoryReversals(tx, trip, old, factory);
  }
  await assertTransactionCompanyScope(tx, trip.retailCompanyId);
  return { factoryVoucherIds: [...factory], retailVoucherIds: [...retail] };
}
