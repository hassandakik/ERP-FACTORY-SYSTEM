import { isRetailManagerRole } from "../pos/retailCheckoutPolicy";
/**
 * Retail stock transfers are source documents, not accounting journals.
 * A transfer between two locations sharing an inventory asset has no GL
 * entries. Present the durable stock operation itself in the Daybook with a
 * reserved display-only ID (outside signed 32-bit voucher/offline IDs).
 * Every filter, count and cursor operates on the combined stream.
 */
/** Only non-POS Retail users see operational transfer documents. Restricted
 * staff must be assigned to one of the actual transfer locations. */
export function retailTransferDaybookCteForUser(
  conditions: string[],
  user: { role: string; userId: string | number },
  bind: (value: unknown) => string
): string {
  return retailTransferDaybookCte(
    conditions,
    isRetailManagerRole(user.role)
      ? "TRUE"
      : `EXISTS (SELECT 1 FROM user_locations ul WHERE ul.company_id = o.company_id
          AND ul.user_id = ${bind(user.userId)} AND ul.location_id IN (src.id, dst.id))`
  );
}

export function retailTransferDaybookCte(conditions: string[], locationCondition: string): string {
  return `
    retail_transfer_rows AS (
      SELECT 'voucher'::text AS row_type, v.voucher_date AS sort_date, 8 AS type_rank, -v.id AS sort_id,
        jsonb_build_object('id', v.id, 'retailTransferId', v.operation_id,
          'sourceModule', 'RetailTransfer', 'retailTransferRevision', v.revision,
          'retailTransferStatus', v.transfer_status, 'voucherNumber', v.voucher_number,
          'companyId', v.company_id, 'voucherType', v.voucher_type,
          'voucherDate', v.voucher_date, 'createdAt', v.created_at,
          'locationId', v.location_id, 'locationName', v.location_name,
          'description', v.description, 'optional', false, 'totalAmount', '0') AS payload
      FROM (
        SELECT -(2147483648::bigint + o.id) AS id, o.id AS operation_id, o.company_id,
          'RETAIL-TRANSFER-' || o.id AS voucher_number, 'Stock Transfer'::text AS voucher_type,
          CASE WHEN o.metadata->>'voucherDate' ~ '^\\d{4}-\\d{2}-\\d{2}$'
            THEN (o.metadata->>'voucherDate')::date ELSE o.created_at::date END AS voucher_date,
          o.created_at, false AS optional, 0::numeric AS total_amount, NULL::text AS source_module,
          COALESCE((o.metadata->>'revision')::int, 0) AS revision,
          CASE WHEN o.operation_type = 'transfer' THEN 'received' ELSE COALESCE(o.metadata->>'status', 'unknown') END AS transfer_status,
          src.id AS location_id, src.name AS location_name,
          'Stock Transfer #' || o.id || ' · ' || src.name || ' → ' || dst.name ||
            CASE WHEN o.metadata->>'status' = 'otw' THEN ' · In transit' ELSE '' END ||
            CASE WHEN COALESCE(o.metadata->>'notes', '') <> '' THEN ' · ' || (o.metadata->>'notes') ELSE '' END AS description
        FROM retail_stock_operations o
        JOIN companies c ON c.id = o.company_id AND c.company_type = 'retail'
        JOIN locations src ON src.company_id = o.company_id AND src.id::text = o.metadata->>'fromLocationId'
        JOIN locations dst ON dst.company_id = o.company_id AND dst.id::text = o.metadata->>'toLocationId'
        WHERE o.company_id = $1 AND o.operation_type IN ('transfer', 'transfer_dispatch')
          AND COALESCE(o.metadata->>'status', 'received') <> 'deleted'
          AND (${locationCondition})
          AND EXISTS (SELECT 1 FROM retail_stock_movements m WHERE m.company_id = o.company_id
            AND m.reference_type = 'retail_transfer' AND m.reference_id = o.id::text)
      ) v
      WHERE ${conditions.filter((condition) => condition !== "v.deleted_at IS NULL").join(" AND ")}
    )
  `;
}
