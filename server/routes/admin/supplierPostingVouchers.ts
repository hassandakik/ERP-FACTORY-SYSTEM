import type { PoolClient } from "pg";
import { parentImportVoucherNumberPattern } from "../../services/accounting/poSupplierReconciliation";
export async function collectVoucherIds(
  client: PoolClient,
  po: { company_id: number; po_number: string; voucher_id: number | null; container_number: string | null },
  expectedCompanyId: number,
  isSubsidiary: boolean
) {
  let voucherIds: number[] = [];
  if (!isSubsidiary && po.voucher_id) {
    voucherIds = [po.voucher_id];
  } else if (isSubsidiary) {
    const markerKey = `infra:po-import:${po.company_id}:${po.po_number}:parent-intercompany`;
    const voucherMatches = await client.query<{ id: number }>(
      `SELECT DISTINCT v.id
               FROM vouchers v
               LEFT JOIN accounting_posting_requests apr ON apr.voucher_id = v.id
              WHERE v.company_id = $1
                AND v.deleted_at IS NULL
                AND (
                  apr.idempotency_key = $2
                  OR (
                    v.voucher_number LIKE $3
                    AND ($5::text IS NULL OR v.description LIKE '%' || $5 || '%')
                  )
                  OR (
                    v.voucher_number LIKE $4
                    AND ($5::text IS NULL OR v.description LIKE '%' || $5 || '%')
                  )
                )
              ORDER BY v.id`,
      [
        expectedCompanyId,
        markerKey,
        parentImportVoucherNumberPattern(po.company_id, po.po_number),
        `INTERCO-PARENT-${po.po_number}-%`,
        po.container_number,
      ]
    );
    voucherIds = voucherMatches.rows.map((row) => row.id);
  }
  return voucherIds;
}
