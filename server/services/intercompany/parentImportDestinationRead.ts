import { pool } from "../../db";
import type { SupplierDestination } from "./supplierDestinationRead";

/**
 * An imported subsidiary PO may post a Journal in its parent rather than
 * attaching that parent voucher to the PO. Use the importer's durable posting
 * identity, not the document number or the container mentioned in free text.
 * The PO and its active purchase voucher must still exist in the authorized
 * subsidiary. This query only supplies statement display metadata.
 */
export const PARENT_IMPORT_DESTINATION_SQL = `
  SELECT marker.voucher_id AS "voucherId",
         min(child.id) AS "destinationCompanyId",
         min(child.name) AS "destinationCompanyName"
    FROM accounting_posting_requests marker
    JOIN vouchers parent_voucher
      ON parent_voucher.id = marker.voucher_id
     AND parent_voucher.company_id = marker.company_id
     AND parent_voucher.voucher_type = 'Journal'
     AND parent_voucher.optional = false
     AND parent_voucher.deleted_at IS NULL
    JOIN companies child
      ON child.parent_company_id = marker.company_id
     AND child.id = ANY($2::int[])
     AND child.id::text = split_part(marker.source_id, ':', 1)
    JOIN purchase_orders po
      ON po.company_id = child.id
     AND po.po_number = split_part(marker.source_id, ':', 2)
     AND po.supplier_id = $3::int
    JOIN vouchers purchase
      ON purchase.id = po.voucher_id
     AND purchase.company_id = po.company_id
     AND purchase.voucher_type = 'Purchase'
     AND purchase.optional = false
     AND purchase.deleted_at IS NULL
    JOIN containers container
      ON container.id = po.container_id
     AND container.company_id = po.company_id
     AND container.deleted_at IS NULL
   WHERE marker.voucher_id = ANY($1::int[])
     AND marker.company_id = ANY($2::int[])
     AND marker.source_type = 'po-import'
     AND marker.source_id = concat(child.id, ':', po.po_number, ':parent-intercompany')
     AND marker.idempotency_key = concat('infra:po-import:', marker.source_id)
   GROUP BY marker.voucher_id
  HAVING count(*) = 1
`;

type ParentImportDestination = SupplierDestination & { voucherId: number };

export async function resolveParentImportDestinations(input: {
  voucherIds: readonly number[];
  accessibleCompanyIds: readonly number[];
  supplierId: number;
}): Promise<Map<number, SupplierDestination>> {
  const { voucherIds, accessibleCompanyIds, supplierId } = input;
  if (!voucherIds.length || !accessibleCompanyIds.length) return new Map();

  const { rows } = await pool.query<ParentImportDestination>(PARENT_IMPORT_DESTINATION_SQL, [
    [...new Set(voucherIds)],
    [...new Set(accessibleCompanyIds)],
    supplierId,
  ]);
  return new Map(rows.map(({ voucherId, ...destination }) => [voucherId, destination]));
}
