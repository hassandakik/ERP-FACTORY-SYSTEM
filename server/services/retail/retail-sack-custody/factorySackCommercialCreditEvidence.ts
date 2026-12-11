import { sql } from "drizzle-orm";
import { z } from "zod";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { positiveId, settlementIdentity, type TripIdentity } from "../factorySackPaymentContracts";

const finalEvidence = z.object({
  identity: z.object(settlementIdentity),
  factoryVoucherIds: z.array(positiveId),
  review: z.object({
    factoryReceivable: z.string().regex(/^\d{1,14}\.\d{2}$/),
  }),
});
function reviewedCreditRows(rows: Record<string, unknown>[], trip: TripIdentity) {
  return rows.flatMap((row) => {
    const saved = finalEvidence.safeParse(row.metadata);
    if (!saved.success) return [];
    const { identity, factoryVoucherIds, review } = saved.data;
    if (identity.retailCompanyId !== trip.retailCompanyId || !factoryVoucherIds.length) return [];
    return [
      {
        correction: String(row.id),
        financial: String(identity.financialId),
        revision: String(identity.revision),
        order_id: String(identity.orderId),
        dispatch: String(identity.dispatchId),
        amount: review.factoryReceivable,
        vouchers: factoryVoucherIds,
      },
    ];
  });
}

/** A commercial credit cancels the earlier signed shipment and has no cash
 * leg. Exclude it from unexplained customer collections only when both
 * companies' correction evidence and its actual posted customer credit match. */
export async function verifiedCommercialCreditsTx(tx: DbTransaction, trip: TripIdentity) {
  await assertTransactionCompanyScope(tx, trip.retailCompanyId);
  const retailRecords = resultRows(
    await tx.execute(sql`
   SELECT id,metadata FROM retail_stock_operations WHERE company_id=${trip.retailCompanyId} AND operation_type='sack_trip_correction'
    AND metadata->'identity'->>'factoryCompanyId'=${String(trip.factoryCompanyId)}
    AND metadata->'identity'->>'customerId'=${String(trip.customerId)} AND metadata->'identity'->>'supplierId'=${String(trip.supplierId)}`)
  );
  await assertTransactionCompanyScope(tx, trip.factoryCompanyId);
  const reviewed = reviewedCreditRows(retailRecords, trip);
  if (!reviewed.length) return [];
  const postings = resultRows<{ id: number }>(
    await tx.execute(sql`
   SELECT v.id FROM jsonb_to_recordset(${JSON.stringify(reviewed)}::jsonb)
     AS c(correction text, financial text, revision text, order_id text, dispatch text, amount numeric, vouchers jsonb)
   JOIN retail_stock_operations s ON s.reference_id=c.financial AND s.idempotency_key='sack-final-credit:'||c.financial||':'||c.revision
   JOIN vouchers v ON v.company_id=s.company_id AND v.id::text=s.metadata->>'voucherId'
   JOIN accounting_posting_requests p ON p.company_id=v.company_id AND p.voucher_id=v.id
   WHERE s.company_id=${trip.factoryCompanyId} AND s.operation_type='sack_combined_trip_credit'
     AND s.metadata->>'customerId'=${String(trip.customerId)} AND s.metadata->>'factoryCompanyId'=${String(trip.factoryCompanyId)}
     AND s.metadata->>'retailCompanyId'=${String(trip.retailCompanyId)} AND s.metadata->>'correctionId'=c.correction
     AND s.metadata->>'financialId'=c.financial AND s.metadata->>'revision'=c.revision
     AND s.metadata->>'orderId'=c.order_id AND s.metadata->>'dispatchId'=c.dispatch
     AND c.vouchers @> jsonb_build_array(v.id) AND v.source_module='FACTORY' AND v.posted_by_engine
     AND v.voucher_number='FDSACK-CR-'||c.financial||'-'||c.revision
     AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,FALSE) AND v.currency='USD' AND (s.metadata->>'amount')::numeric=c.amount AND v.reversal_of_voucher_id IS NULL
     AND NOT EXISTS(SELECT 1 FROM vouchers rev WHERE rev.company_id=v.company_id AND rev.reversal_of_voucher_id=v.id
       AND rev.deleted_at IS NULL AND NOT COALESCE(rev.optional,FALSE))
     AND (SELECT COALESCE(SUM(e.debit_amount),0)=v.total_amount AND COALESCE(SUM(e.credit_amount),0)=v.total_amount
          FROM voucher_entries e WHERE e.company_id=v.company_id AND e.voucher_id=v.id)
     AND p.source_type='factory-sack-commercial-credit' AND p.source_id=c.financial||':'||c.revision||':credit'
     AND p.idempotency_key='infra:'||p.source_type||':'||p.source_id
     AND (SELECT COALESCE(SUM(e.credit_amount-e.debit_amount),0) FROM voucher_entries e
          WHERE e.company_id=v.company_id AND e.voucher_id=v.id AND e.customer_id=${trip.customerId})=c.amount
  `)
  );
  return postings.map((posting) => Number(posting.id));
}
