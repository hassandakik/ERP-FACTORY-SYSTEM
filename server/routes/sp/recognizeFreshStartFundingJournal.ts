import { sql } from "drizzle-orm";
import type { SpContainer } from "@shared/schema";
import { FRESH_START_OTW_SOURCE_NAME } from "@shared/goldenCoastOtwSource";
import { resultRows } from "../../lib/queryResult";
import type { DatabaseTransaction } from "./spGoldenCoastContainerOffloadRoutesValidateFundingAccount";

/**
 * Some previously posted Fresh Start journals have lost their posting-request
 * marker. Recognize only the original engine journal bound to this invoice;
 * never create a replacement voucher or fabricate an idempotency fingerprint.
 * The caller still verifies the actual ledger entries and invoice calculation.
 */
export async function recognizeFreshStartFundingJournal(
  tx: DatabaseTransaction,
  container: SpContainer
): Promise<boolean> {
  if (container.supplierName !== FRESH_START_OTW_SOURCE_NAME || container.supplierId != null) return false;
  const { companyId, goodsOtwVoucherId, invoiceNumber, invoiceDate, invoiceTotalUsd } = container;
  const result = await tx.execute(sql`
    SELECT v.id
    FROM vouchers v
    WHERE v.id = ${goodsOtwVoucherId}
      AND v.company_id = ${companyId}
      AND v.posted_by_engine = true
      AND v.deleted_at IS NULL
      AND v.reversal_of_voucher_id IS NULL
      AND v.optional = false
      AND v.voucher_type = 'Journal'
      AND v.currency = 'USD'
      AND v.source_module IS NULL
      AND v.supplier_id IS NULL
      AND v.voucher_number ~ ${"^GC-C8-" + companyId + "-[A-Za-z0-9._:-]{1,48}-F$"}
      AND v.description = ${"Golden Coast Fresh Start container funding — " + invoiceNumber}
      AND v.voucher_date = ${invoiceDate}
      AND v.total_amount = ${invoiceTotalUsd}
      AND v.total_amount > 0
      AND NOT EXISTS (
        SELECT 1 FROM vouchers r
        WHERE r.company_id = v.company_id AND r.reversal_of_voucher_id = v.id AND r.deleted_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM accounting_posting_requests p
        WHERE p.company_id = v.company_id AND p.voucher_id = v.id
      )
      AND (SELECT count(*) FROM sp_containers c
        WHERE c.company_id = v.company_id AND c.goods_otw_voucher_id = v.id) = 1
    FOR UPDATE OF v
  `);
  return resultRows(result).length === 1;
}
