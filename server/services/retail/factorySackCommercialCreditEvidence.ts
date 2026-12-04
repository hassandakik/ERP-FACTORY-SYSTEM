import { sql } from "drizzle-orm";
import { z } from "zod";
import type { DbTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import {
  positiveId,
  settlementIdentity,
  type TripIdentity,
} from "./factorySackPaymentContracts";

const finalEvidence = z.object({
  identity: z.object(settlementIdentity),
  factoryVoucherIds: z.array(positiveId),
  review: z.object({
    factoryReceivable: z.string().regex(/^\d{1,14}\.\d{2}$/),
  }),
});
/** A commercial credit cancels the earlier signed shipment and has no cash
 * leg. Exclude it from unexplained customer collections only when both
 * companies' correction evidence and its actual posted customer credit match. */
export async function verifiedCommercialCreditsTx(
  tx: DbTransaction,
  trip: TripIdentity,
) {
  await assertTransactionCompanyScope(tx, trip.retailCompanyId);
  const retailRecords = resultRows(
    await tx.execute(sql`
   SELECT id,metadata FROM retail_stock_operations WHERE company_id=${trip.retailCompanyId} AND operation_type='sack_trip_correction'
    AND metadata->'identity'->>'factoryCompanyId'=${String(trip.factoryCompanyId)}
    AND metadata->'identity'->>'customerId'=${String(trip.customerId)} AND metadata->'identity'->>'supplierId'=${String(trip.supplierId)}`),
  );
  await assertTransactionCompanyScope(tx, trip.factoryCompanyId);
  const verified: number[] = [];
  for (const row of retailRecords) {
    const saved = finalEvidence.safeParse(row.metadata);
    if (!saved.success) continue;
    const { identity, factoryVoucherIds, review } = saved.data;
    if (
      identity.retailCompanyId !== trip.retailCompanyId ||
      !factoryVoucherIds.length
    )
      continue;
    const [posting] = resultRows<{ id: number }>(
      await tx.execute(sql`
   SELECT v.id FROM retail_stock_operations s
   JOIN vouchers v ON v.company_id=s.company_id AND v.id::text=s.metadata->>'voucherId'
   JOIN accounting_posting_requests p ON p.company_id=v.company_id AND p.voucher_id=v.id
   WHERE s.company_id=${trip.factoryCompanyId} AND s.operation_type='sack_combined_trip_credit'
     AND s.reference_id=${String(identity.financialId)} AND s.idempotency_key=${"sack-final-credit:" + identity.financialId + ":" + identity.revision}
     AND s.metadata->>'customerId'=${String(trip.customerId)} AND s.metadata->>'factoryCompanyId'=${String(trip.factoryCompanyId)}
     AND s.metadata->>'retailCompanyId'=${String(trip.retailCompanyId)} AND s.metadata->>'correctionId'=${String(row.id)}
     AND s.metadata->>'financialId'=${String(identity.financialId)} AND s.metadata->>'revision'=${String(identity.revision)}
     AND s.metadata->>'orderId'=${String(identity.orderId)} AND s.metadata->>'dispatchId'=${String(identity.dispatchId)}
     AND v.id IN (${sql.join(
       factoryVoucherIds.map((id) => sql`${id}`),
       sql`,`,
     )}) AND v.source_module='FACTORY' AND v.posted_by_engine
     AND v.voucher_number=${"FDSACK-CR-" + identity.financialId + "-" + identity.revision}
     AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,FALSE) AND v.currency='USD' AND (s.metadata->>'amount')::numeric=${review.factoryReceivable} AND v.reversal_of_voucher_id IS NULL
     AND NOT EXISTS(SELECT 1 FROM vouchers rev WHERE rev.company_id=v.company_id AND rev.reversal_of_voucher_id=v.id
       AND rev.deleted_at IS NULL AND NOT COALESCE(rev.optional,FALSE))
     AND (SELECT COALESCE(SUM(e.debit_amount),0)=v.total_amount AND COALESCE(SUM(e.credit_amount),0)=v.total_amount
          FROM voucher_entries e WHERE e.company_id=v.company_id AND e.voucher_id=v.id)
     AND p.source_type='factory-sack-commercial-credit' AND p.source_id=${identity.financialId + ":" + identity.revision + ":credit"}
     AND p.idempotency_key='infra:'||p.source_type||':'||p.source_id
     AND (SELECT COALESCE(SUM(e.credit_amount-e.debit_amount),0) FROM voucher_entries e
          WHERE e.company_id=v.company_id AND e.voucher_id=v.id AND e.customer_id=${trip.customerId})=${review.factoryReceivable}
  `),
    );
    if (posting) verified.push(Number(posting.id));
  }
  return verified;
}
