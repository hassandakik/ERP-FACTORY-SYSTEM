import { sql, type SQLWrapper } from "drizzle-orm";
import { retailStockOperations } from "@shared/schema";

type Source = { factoryCompanyId: number; baleId: number; financialId: number; revision: number };
/** A past receipt stops occupying a physical origin only after the linked
 * correction archived its reservation and exactly cancelled its original
 * supplier credit. Names, matching amounts, or a 'reversed' label alone do
 * not release the namespace. Ordinary supplier imports retain their guard. */
export function verifiedRetiredFactorySack(companyId: number, receiptId: SQLWrapper, source?: Source) {
  return sql`EXISTS(
   SELECT 1 FROM retail_stock_operations old
   JOIN retail_stock_operations archived ON archived.company_id=old.company_id
     AND archived.id::text=old.metadata->>'reservationId' AND archived.operation_type='sack_reservation_reversed'
   JOIN retail_stock_operations correction ON correction.company_id=old.company_id
     AND correction.id::text=old.metadata->>'tripCorrectionId' AND correction.operation_type='sack_trip_correction'
   WHERE old.company_id=${companyId} AND old.id=${receiptId} AND old.operation_type IN ('sack_intake_draft','pending_sack')
     AND old.metadata->>'sourceType'='factory' AND old.metadata->>'status'='reversed' AND old.metadata->>'accountingStatus'='reversed'
     AND archived.metadata->>'tripCorrectionId'=correction.id::text
     AND archived.metadata->>'sourceClaimId'=old.metadata->>'sourceClaimId'
     AND archived.metadata->>'factoryCompanyId'=old.metadata->>'factoryCompanyId'
     AND archived.metadata->>'baleId'=old.metadata->>'baleId' AND archived.metadata->>'supplierId'=old.metadata->>'supplierId'
     AND archived.metadata->>'revision'=old.metadata->>'revision'
     AND correction.metadata->'identity'->>'financialId'=old.metadata->>'financialId'
     AND correction.metadata->'identity'->>'sourceFingerprint'=old.metadata->>'sourceFingerprint'
     AND correction.metadata->'identity'->>'factoryCompanyId'=old.metadata->>'factoryCompanyId'
     AND jsonb_typeof(correction.metadata->'factoryVoucherIds')='array'
     AND correction.metadata->'retailReversals' @> jsonb_build_array(jsonb_build_object('receiptId',old.id,'voucherId',old.metadata->'reversalVoucherId'))
     ${
       source
         ? sql`AND old.metadata->>'factoryCompanyId'=${String(source.factoryCompanyId)} AND old.metadata->>'baleId'=${String(source.baleId)}
       AND (old.metadata->>'financialId'<>${String(source.financialId)} OR (old.metadata->>'revision')::int<${source.revision})`
         : sql``
     }
     AND ((old.metadata->>'voucherId' IS NULL AND old.metadata->>'reversalVoucherId' IS NULL AND (old.metadata->>'baseTotal')::numeric=0)
       OR EXISTS (
         SELECT 1 FROM vouchers original JOIN vouchers rv ON rv.company_id=original.company_id AND rv.reversal_of_voucher_id=original.id
         JOIN accounting_posting_requests po ON po.company_id=old.company_id AND po.voucher_id=original.id AND po.source_type='retail-pending-sack'
           AND po.source_id=old.id::text AND po.idempotency_key='retail-pending-sack:'||old.company_id::text||':'||old.id::text
         JOIN accounting_posting_requests pr ON pr.company_id=old.company_id AND pr.voucher_id=rv.id AND pr.source_type='retail-sack-reversal'
           AND pr.source_id=old.id::text AND pr.idempotency_key='retail-sack-reversal:'||old.company_id::text||':'||old.id::text
         JOIN voucher_entries e ON e.company_id=original.company_id AND e.voucher_id=original.id AND e.supplier_id::text=old.metadata->>'supplierId'
         JOIN voucher_entries re ON re.company_id=rv.company_id AND re.voucher_id=rv.id AND re.supplier_id=e.supplier_id
         WHERE original.company_id=old.company_id AND original.id::text=old.metadata->>'voucherId' AND rv.id::text=old.metadata->>'reversalVoucherId'
           AND original.voucher_number='RETAIL-SACK-'||old.id::text AND rv.voucher_number='RETAIL-SACK-REV-'||old.id::text
           AND original.posted_by_engine AND rv.posted_by_engine AND original.deleted_at IS NULL AND rv.deleted_at IS NULL
           AND NOT COALESCE(original.optional,false) AND NOT COALESCE(rv.optional,false)
           AND e.debit_amount=0 AND e.credit_amount=(old.metadata->>'baseTotal')::numeric
           AND re.credit_amount=0 AND re.debit_amount=e.credit_amount
           AND NOT EXISTS(SELECT 1 FROM vouchers undo WHERE undo.company_id=rv.company_id AND undo.reversal_of_voucher_id=rv.id
             AND undo.deleted_at IS NULL AND NOT COALESCE(undo.optional,false))
       ))
 )`;
}
export function retiredFactorySackExclusion(companyId: number, source?: Source) {
  return source ? sql`NOT ${verifiedRetiredFactorySack(companyId, retailStockOperations.id, source)}` : undefined;
}
