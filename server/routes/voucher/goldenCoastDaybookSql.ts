// Project the posted journal once. Never add a second payment or invoice freight.
export const gcOffloadPredicate = "v.voucher_type = 'Journal' AND v.voucher_number LIKE 'GC-C8-%-O'";

export function gcOffloadDescriptionSql(isPosParam: string) {
  return `CASE WHEN ${gcOffloadPredicate} AND NOT ${isPosParam}::boolean THEN (
    SELECT concat_ws(chr(10),
      'Offload · ' || COALESCE(NULLIF(trim(sc.container_number), ''), sc.invoice_number)
        || COALESCE(' · ' || NULLIF(trim(v.location_name), ''), ''),
      (
        SELECT string_agg(
          concat_ws(' · ',
            CASE oc.charge_type WHEN 'transport' THEN 'Transport' WHEN 'duty' THEN 'Duty'
              ELSE COALESCE(NULLIF(trim(oc.description), ''), 'Other charges') END,
            CASE WHEN oc.charge_type IN ('transport', 'duty')
                   AND lower(trim(oc.description)) <> oc.charge_type THEN NULLIF(trim(oc.description), '') END,
            '$' || to_char(oc.amount_usd, 'FM999,999,999,999,999,990.00')
          ), chr(10) ORDER BY oc.id)
        FROM sp_offload_charges oc
        WHERE oc.company_id = so.company_id AND oc.offload_id = so.id AND oc.amount_usd > 0
      ),
      CASE WHEN so.total_landed_cost_usd > 0 THEN (
        SELECT CASE WHEN ba.id IS NOT NULL OR la.account_type IN ('Cash', 'Bank')
                    THEN 'Paid from ' ELSE 'Credited to ' END || COALESCE(ba.name, la.name)
        FROM voucher_entries ve
        LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id AND la.company_id = so.company_id
        LEFT JOIN bank_accounts ba ON ba.id = ve.bank_account_id AND ba.company_id = so.company_id
        WHERE ve.voucher_id = so.voucher_id_stock AND ve.credit_amount > 0
          AND ve.narration IN ('Golden Coast container #' || so.container_id || ' cutover charges paid at offload',
                               'Golden Coast container #' || so.container_id || ' clears funded reserve')
        ORDER BY ve.id LIMIT 1
      ) END
    )
    FROM sp_offloads so
    JOIN sp_containers sc ON sc.id = so.container_id AND sc.company_id = so.company_id
    WHERE so.company_id = v.company_id AND so.voucher_id_stock = v.id
    ORDER BY so.id LIMIT 1
  ) END`;
}
