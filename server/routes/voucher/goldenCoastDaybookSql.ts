import { GC_CHARGE_VIEW_BASE, GC_OFFLOAD_VIEW_BASE } from "@shared/goldenCoastDaybookIds";

// The source journal is immutable. Only replace its Daybook display when every
// charge and the original inventory debit can be traced to the same company.
export const gcOffloadPredicate = "v.voucher_type = 'Journal' AND v.voucher_number LIKE 'GC-C8-%-O'";


// A completed reversal is a cancellation in the operational Daybook, not a
// second transaction to display. Keep both posted vouchers in the accounting
// ledger and audit history. Only suppress a verified, same-company pair from
// the recorded reversal; a missing, deleted, optional or mismatched side must
// remain visible for investigation. The replacement offload has a new ID.
export const gcCancelledOffloadVoucherIdsSql = `
  SELECT r.company_id, original.id AS original_voucher_id, reversal.id AS reversal_voucher_id
  FROM sp_offload_reversals r
  JOIN sp_offloads so ON so.id = r.offload_id AND so.company_id = r.company_id
    AND so.container_id = r.container_id
  JOIN vouchers original ON original.id = so.voucher_id_stock AND original.company_id = r.company_id
  JOIN vouchers reversal ON reversal.company_id = r.company_id
    AND reversal.voucher_number = 'GC-C8-REV-' || r.company_id || '-' || r.offload_id
  WHERE r.company_id = $1
    AND r.voucher_ids_original = jsonb_build_array(original.id)
    AND r.voucher_ids_reversal = jsonb_build_array(reversal.id)
    AND original.voucher_number LIKE 'GC-C8-%-O'
    AND original.voucher_type = 'Journal' AND reversal.voucher_type = 'Journal'
    AND reversal.source_module = 'SP'
    AND original.currency = 'USD' AND reversal.currency = 'USD'
    AND CAST(original.total_amount AS numeric) = CAST(reversal.total_amount AS numeric)
    AND original.deleted_at IS NULL AND reversal.deleted_at IS NULL
    AND NOT original.optional AND NOT reversal.optional
`;

// Each explicit charge must resolve to the original journal's exact aggregate
// credit for its selected account. Account kind and ID both participate.
export function gcExplicitChargeCreditSql(voucherId: "v.id" | "s.voucher_id", containerId: "so.container_id" | "s.container_id"): string {
  return `
    SELECT ve.id, ve.ledger_account_id, ve.bank_account_id, COALESCE(la.name, ba.name) AS name
    FROM voucher_entries ve
    LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.company_id = oc.company_id
    LEFT JOIN bank_accounts ba ON ba.id = ve.bank_account_id AND ba.company_id = oc.company_id
    WHERE ve.voucher_id = ${voucherId} AND ve.company_id = oc.company_id
      AND ((oc.credit_ledger_account_id IS NOT NULL AND oc.credit_bank_account_id IS NULL AND la.id = oc.credit_ledger_account_id)
        OR (oc.credit_bank_account_id IS NOT NULL AND oc.credit_ledger_account_id IS NULL AND ba.id = oc.credit_bank_account_id))
      AND ve.ledger_account_id IS NOT DISTINCT FROM oc.credit_ledger_account_id
      AND ve.bank_account_id IS NOT DISTINCT FROM oc.credit_bank_account_id
      AND ve.narration = 'Golden Coast container #' || ${containerId} || ' cutover charges paid at offload'
      AND ve.credit_amount = (
        SELECT SUM(grouped.amount_usd) FROM sp_offload_charges grouped
        WHERE grouped.company_id = oc.company_id AND grouped.offload_id = oc.offload_id
          AND grouped.credit_ledger_account_id IS NOT DISTINCT FROM oc.credit_ledger_account_id
          AND grouped.credit_bank_account_id IS NOT DISTINCT FROM oc.credit_bank_account_id
      )
    ORDER BY ve.id LIMIT 1
  `;
}

export const gcOffloadSourcesSql = `
  SELECT so.id AS offload_id, so.company_id, so.container_id, so.total_qty,
    so.total_base_cost_usd, so.total_final_cost_usd, so.total_landed_cost_usd,
    so.offload_date, v.id AS voucher_id, v.voucher_number, v.created_at,
    v.location_id, COALESCE(l.name, v.location_name) AS location_name,
    COALESCE(NULLIF(trim(sc.container_number), ''), sc.invoice_number) AS container_number,
    debit.id AS debit_id, debit.ledger_account_id AS debit_account_id, debit.name AS debit_name,
    credit.id AS credit_id, credit.ledger_account_id AS credit_ledger_id,
    credit.bank_account_id AS credit_bank_id, credit.name AS credit_name,
    credit.reserve, charges.duties, charges.transport
  FROM sp_offloads so
  JOIN sp_containers sc ON sc.id = so.container_id AND sc.company_id = so.company_id
  JOIN vouchers v ON v.id = so.voucher_id_stock AND v.company_id = so.company_id
  LEFT JOIN locations l ON l.id = v.location_id AND l.company_id = so.company_id
  JOIN LATERAL (
    SELECT ve.id, ve.ledger_account_id, la.name
    FROM voucher_entries ve
    JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.company_id = so.company_id
    WHERE ve.voucher_id = v.id AND ve.company_id = so.company_id AND ve.debit_amount = so.total_final_cost_usd
      AND ve.narration = 'Golden Coast container #' || so.container_id || ' stock received'
    ORDER BY ve.id LIMIT 1
  ) debit ON true
  LEFT JOIN LATERAL (
    SELECT ve.id, ve.ledger_account_id, ve.bank_account_id, COALESCE(la.name, ba.name) AS name,
      ve.narration = 'Golden Coast container #' || so.container_id || ' clears funded reserve' AS reserve
    FROM voucher_entries ve
    LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.company_id = so.company_id
    LEFT JOIN bank_accounts ba ON ba.id = ve.bank_account_id AND ba.company_id = so.company_id
    WHERE ve.voucher_id = v.id AND ve.company_id = so.company_id AND COALESCE(la.id, ba.id) IS NOT NULL
      AND ((ve.narration = 'Golden Coast container #' || so.container_id || ' cutover charges paid at offload'
            AND ve.credit_amount = so.total_landed_cost_usd)
        OR (ve.narration = 'Golden Coast container #' || so.container_id || ' clears funded reserve'
            AND ve.credit_amount >= so.total_landed_cost_usd))
    ORDER BY ve.id LIMIT 1
  ) credit ON so.total_landed_cost_usd > 0
  CROSS JOIN LATERAL (
    SELECT COALESCE(sum(oc.amount_usd), 0) AS total,
      count(*) AS charge_count,
      count(*) FILTER (WHERE oc.credit_ledger_account_id IS NOT NULL OR oc.credit_bank_account_id IS NOT NULL) AS assigned_count,
      COALESCE(sum(oc.amount_usd) FILTER (WHERE oc.charge_type = 'duty'), 0) AS duties,
      COALESCE(sum(oc.amount_usd) FILTER (WHERE oc.charge_type = 'transport'), 0) AS transport
    FROM sp_offload_charges oc WHERE oc.company_id = so.company_id AND oc.offload_id = so.id
  ) charges
  WHERE so.company_id = $1 AND sc.status = 'offloaded' AND ${gcOffloadPredicate}
    AND v.deleted_at IS NULL AND NOT v.optional
    AND charges.total = so.total_landed_cost_usd
    AND NOT EXISTS (SELECT 1 FROM sp_offloads duplicate WHERE duplicate.company_id = so.company_id
      AND duplicate.voucher_id_stock = v.id AND duplicate.id <> so.id)
    AND (charges.total = 0 OR (charges.assigned_count = 0 AND credit.id IS NOT NULL)
      OR (charges.assigned_count = charges.charge_count AND NOT EXISTS (
        SELECT 1 FROM sp_offload_charges oc
        WHERE oc.company_id = so.company_id AND oc.offload_id = so.id
          AND NOT EXISTS (${gcExplicitChargeCreditSql("v.id", "so.container_id")})
      )))
    AND EXISTS (SELECT 1 FROM sp_stock_movements sm WHERE sm.company_id = so.company_id
      AND sm.offload_id = so.id AND sm.qty_in > 0 AND sm.source_type <> 'offload_reversed')
    AND NOT EXISTS (SELECT 1 FROM sp_offload_reversals rev
      WHERE rev.company_id = so.company_id AND rev.offload_id = so.id)
`;

export const gcChargeDescriptionSql = `
  (CASE oc.charge_type WHEN 'duty' THEN 'Duties' WHEN 'transport' THEN 'Transport charges'
       ELSE COALESCE(NULLIF(trim(oc.description), ''), 'Other charges') END)
  || CASE WHEN s.reserve THEN ' settled from reserve for ' ELSE ' paid for ' END || s.container_number
`;

// Projected types and amounts participate in the same request filters. All
// source visibility, company, date, POS and cost-center restrictions still
// refer to the original journal.
export function gcDocumentPredicates(conditions: string[]): string {
  return conditions.map((condition) => {
    if (condition === gcOffloadPredicate) return "doc.voucher_type = 'Offload'";
    if (condition.startsWith("v.voucher_type = ") || condition.startsWith("v.voucher_type IN "))
      return condition.replace("v.voucher_type", "doc.voucher_type");
    if (condition.startsWith("v.total_amount::numeric ")) return condition.replace("v.total_amount", "doc.amount");
    if (condition.includes("v.voucher_number ILIKE"))
      return condition.replaceAll("v.description", "doc.description").replaceAll("v.voucher_number", "doc.number")
        .replaceAll("v.location_name", "s.location_name");
    return condition;
  }).join(" AND ");
}

export function gcDaybookCtes(conditions: string[], isPosParam: string): string {
  return `
    gc_sources AS (${gcOffloadSourcesSql} AND NOT ${isPosParam}::boolean AND v.voucher_date BETWEEN $2::date AND $3::date),
    gc_rows AS (
      SELECT doc.row_type, s.offload_date AS sort_date, doc.type_rank, doc.id AS sort_id, doc.payload
      FROM gc_sources s JOIN vouchers v ON v.id = s.voucher_id AND v.company_id = s.company_id
      CROSS JOIN LATERAL (
        SELECT 'offload'::text AS row_type, 'Offload'::text AS voucher_type, 99 AS type_rank,
          -(${GC_OFFLOAD_VIEW_BASE}::bigint + s.offload_id) AS id,
          s.voucher_number AS number, s.container_number || ' — ' || COALESCE(s.location_name, '') AS description,
          s.total_final_cost_usd AS amount,
          jsonb_build_object('id', -(${GC_OFFLOAD_VIEW_BASE}::bigint + s.offload_id),
            'companyId', s.company_id, 'containerId', s.container_id, 'containerNumber', s.container_number,
            'locationId', s.location_id, 'locationName', s.location_name, 'offloadedAt', s.offload_date,
            'totalBales', s.total_qty, 'itemsTotal', s.total_final_cost_usd,
            'duties', s.duties, 'transportFees', s.transport, 'officeCharges', 0, 'transferCharges', 0,
            'totalCharges', s.total_landed_cost_usd, 'additionalCostPerBale',
            s.total_landed_cost_usd / NULLIF(s.total_qty, 0)) AS payload
        UNION ALL
        SELECT 'voucher', 'Payment', 4, ${GC_CHARGE_VIEW_BASE}::bigint + oc.id,
          'GC-CHARGE-' || oc.id, ${gcChargeDescriptionSql}, oc.amount_usd,
          jsonb_build_object('id', ${GC_CHARGE_VIEW_BASE}::bigint + oc.id, 'companyId', s.company_id,
            'voucherNumber', 'GC-CHARGE-' || oc.id, 'voucherType', 'Payment', 'description', ${gcChargeDescriptionSql},
            'voucherDate', s.offload_date, 'createdAt', s.created_at, 'locationName', s.location_name,
            'totalAmount', oc.amount_usd, 'currency', 'USD', 'optional', false,
            'sourceModule', 'GC_OFFLOAD_CHARGE_VIEW', 'gcOffloadViewId', -(${GC_OFFLOAD_VIEW_BASE}::bigint + s.offload_id),
            'gcSourceVoucherNumber', s.voucher_number)
        FROM sp_offload_charges oc WHERE oc.company_id = s.company_id AND oc.offload_id = s.offload_id
          AND oc.amount_usd > 0
      ) doc
      WHERE ${gcDocumentPredicates(conditions)}
    )`;
}