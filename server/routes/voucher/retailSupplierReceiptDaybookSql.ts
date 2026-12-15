import { isRetailManagerRole } from "../pos/retailCheckoutPolicy";

/** Zero-value supplier receipts are stock documents, not zero debit/credit journals.
 * Their original operation remains the source of truth, including after a posting
 * was retired by a cost correction. Do not recreate stock, payables or GL entries. */
export function retailSupplierReceiptDaybookCteForUser(
  conditions: string[],
  user: { role: string; userId: string | number },
  bind: (value: unknown) => string
): string {
  const locationCondition = isRetailManagerRole(user.role)
    ? "TRUE"
    : "EXISTS (SELECT 1 FROM user_locations ul WHERE ul.company_id = o.company_id AND ul.user_id = " +
      bind(user.userId) +
      " AND ul.location_id = l.id)";
  return `
    retail_receipt_rows AS (
      SELECT 'voucher'::text AS row_type, v.voucher_date AS sort_date, 11 AS type_rank, -v.id AS sort_id,
        jsonb_build_object('id', v.id, 'retailPurchaseId', v.operation_id,
          'sourceModule', 'RetailReceipt', 'voucherNumber', v.voucher_number,
          'companyId', v.company_id, 'voucherType', v.voucher_type,
          'voucherDate', v.voucher_date, 'createdAt', v.created_at,
          'locationId', v.location_id, 'locationName', v.location_name,
          'description', v.description, 'optional', false, 'totalAmount', '0',
          'currency', v.currency) AS payload
      FROM (
        SELECT -(2147483648::bigint + o.id) AS id, o.id AS operation_id, o.company_id,
          'RETAIL-SUP-' || o.id AS voucher_number, 'Stock Receipt'::text AS voucher_type,
          CASE WHEN o.metadata->>'invoiceDate' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
            THEN (o.metadata->>'invoiceDate')::date ELSE o.created_at::date END AS voucher_date,
          o.created_at, false AS optional, 0::numeric AS total_amount, NULL::text AS source_module,
          l.id AS location_id, l.name AS location_name,
          COALESCE(o.metadata->>'currency', 'USD') AS currency,
          'Supplier stock receipt · ' || COALESCE(o.metadata->>'invoiceReference', o.reference_id, o.id::text) ||
            CASE WHEN COALESCE(o.metadata->>'sackReference', '') <> '' THEN ' · ' || (o.metadata->>'sackReference') ELSE '' END AS description
        FROM retail_stock_operations o
        JOIN companies c ON c.id = o.company_id AND c.company_type = 'retail'
        JOIN locations l ON l.company_id = o.company_id AND l.id::text = o.metadata->>'locationId'
        WHERE o.company_id = $1 AND o.operation_type = 'supplier_purchase'
          AND COALESCE(o.metadata->>'purchaseTotal', '') ~ '^0([.]0+)?$'
          AND COALESCE(o.metadata->>'baseTotal', '') ~ '^0([.]0+)?$'
          AND (o.metadata->>'zeroValueUnposted' = 'true' OR
            EXISTS (SELECT 1 FROM vouchers retired WHERE retired.company_id = o.company_id
              AND retired.id::text = o.metadata->>'voucherId' AND retired.deleted_at IS NOT NULL
              AND retired.id::text = o.metadata->'zeroValuePosting'->>'retiredVoucherId'
              AND retired.original_voucher_number = 'RETAIL-SUP-' || o.id))
          AND (${locationCondition})
          AND EXISTS (SELECT 1 FROM retail_stock_movements m WHERE m.company_id = o.company_id
            AND m.reference_type = 'supplier_purchase' AND m.reference_id = o.id::text
            AND m.movement_type = 'receive' AND m.metadata->>'removedFromPurchaseByOperationId' IS NULL)
          AND NOT EXISTS (SELECT 1 FROM vouchers live WHERE live.company_id = o.company_id
            AND live.deleted_at IS NULL AND (live.voucher_number = 'RETAIL-SUP-' || o.id
              OR live.id::text = o.metadata->>'voucherId'))
          AND NOT EXISTS (SELECT 1 FROM accounting_posting_requests apr
            JOIN vouchers live ON live.company_id = apr.company_id AND live.id = apr.voucher_id
            WHERE apr.company_id = o.company_id AND apr.source_type = 'retail-supplier-purchase'
              AND apr.source_id = o.id::text AND live.deleted_at IS NULL)
      ) v
      WHERE ${conditions.filter((condition) => condition !== "v.deleted_at IS NULL").join(" AND ")}
    )
  `;
}
