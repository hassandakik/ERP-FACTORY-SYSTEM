import { sql } from "drizzle-orm";
import { resultRows } from "../../../lib/queryResult";
import type { ReversalReceipt } from "./reverseSubmittedSackTx";

/** A previous external sack reversal is not a cash payment or advance. Exclude
 * only an intact, engine-posted mirror of that supplier's original receipt,
 * tied to its retired operation and both canonical posting requests. */
const verifiedExternalSackReversal = sql`EXISTS (
  SELECT 1 FROM retail_stock_operations r
  JOIN vouchers o ON o.company_id=r.company_id AND o.id=v.reversal_of_voucher_id
  JOIN accounting_posting_requests po ON po.company_id=r.company_id AND po.voucher_id=o.id
    AND po.source_type='retail-pending-sack' AND po.source_id=r.id::text
    AND po.idempotency_key='retail-pending-sack:'||r.company_id::text||':'||r.id::text
  JOIN accounting_posting_requests pr ON pr.company_id=r.company_id AND pr.voucher_id=v.id
    AND pr.source_type='retail-sack-reversal' AND pr.source_id=r.id::text
    AND pr.idempotency_key='retail-sack-reversal:'||r.company_id::text||':'||r.id::text
  JOIN voucher_entries e ON e.company_id=o.company_id AND e.voucher_id=o.id AND e.supplier_id=ve.supplier_id
  WHERE r.company_id=v.company_id AND r.operation_type='pending_sack'
    AND r.metadata->>'receiptKind'='external' AND r.metadata->>'sourceType'='external'
    AND r.metadata->>'status'='reversed' AND r.metadata->>'accountingStatus'='reversed'
    AND r.metadata->>'supplierId'=ve.supplier_id::text
    AND r.metadata->>'voucherId'=o.id::text AND r.metadata->>'reversalVoucherId'=v.id::text
    AND o.voucher_number='RETAIL-SACK-'||r.id::text AND v.voucher_number='RETAIL-SACK-REV-'||r.id::text
    AND o.source_module='Retail' AND v.source_module='Retail' AND o.posted_by_engine AND v.posted_by_engine
    AND o.deleted_at IS NULL AND NOT COALESCE(o.optional,FALSE) AND o.reversal_of_voucher_id IS NULL
    AND ve.credit_amount=0 AND e.debit_amount=0 AND e.credit_amount=ve.debit_amount
    AND o.total_amount=v.total_amount AND v.total_amount=ve.debit_amount
    AND NOT EXISTS(SELECT 1 FROM vouchers undo WHERE undo.company_id=v.company_id AND undo.reversal_of_voucher_id=v.id
      AND undo.deleted_at IS NULL AND NOT COALESCE(undo.optional,FALSE))
)`;

export async function verifySupplierSettlement({
  tx,
  companyId,
  meta,
  verifiedFactory,
}: Pick<ReversalReceipt, "tx" | "companyId" | "meta" | "verifiedFactory">) {
  if (meta.voucherId) {
    const allowed = verifiedFactory?.allowedDebitVoucherIds ?? [];
    if (allowed.some((id) => !Number.isSafeInteger(id) || id < 1)) throw Error("Invalid settlement voucher identity");
    const excluded = allowed.length
      ? sql`AND v.id NOT IN (${sql.join(
          allowed.map((id) => sql`${id}`),
          sql`, `
        )})`
      : sql``;
    const [settlement] = resultRows(
      await tx.execute(sql`
        SELECT 1 AS found FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id
        WHERE v.company_id=${companyId} AND ve.company_id=${companyId} AND ve.supplier_id=${meta.supplierId}
          AND v.deleted_at IS NULL AND COALESCE(v.optional,FALSE)=FALSE AND COALESCE(ve.debit_amount,0)>0
          ${excluded} AND NOT ${verifiedExternalSackReversal} LIMIT 1
      `)
    );
    if (settlement) throw Error("Supplier settlement requires reconciliation before sack reversal");
  }
}
