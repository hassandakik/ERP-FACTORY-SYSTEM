// The receipt, its local payments and its reversal are immutable evidence.
// A Daybook removal is an append-only event, never a second GL reversal.
export const removeRetiredLocalChargeSql = `
  INSERT INTO public.intercompany_audit_events
    (event_key, relationship_id, source_company_id, actor_user_id, event_type, source_reference, payload)
  SELECT 'daybook-retired-charge:' || v.company_id || ':' || v.id,
    r.relationship_id, v.company_id, $3, 'daybook-retired-charge-removed', v.id::text,
    jsonb_build_object('receiptId', r.id, 'tradeId', r.trade_id, 'voucherId', v.id,
      'reversalEventId', a.id, 'destinationCompanyId', v.company_id)
  FROM public.vouchers v
  JOIN public.intercompany_receipt_local_charge_vouchers c
    ON c.voucher_id = v.id AND c.destination_company_id = v.company_id
  JOIN public.intercompany_receipt_local_charge_vouchers first_charge
    ON first_charge.trade_id = c.trade_id AND first_charge.destination_company_id = v.company_id
    AND first_charge.receipt_generation = c.receipt_generation
  JOIN public.intercompany_destination_receipts r
    ON r.local_charge_voucher_id = first_charge.voucher_id AND r.trade_id = c.trade_id
    AND r.destination_company_id = v.company_id AND r.accounting_basis = 'historical-periodic'
  JOIN public.intercompany_audit_events a
    ON a.event_key = 'ic-linked-receipt-reversed:' || r.id
    AND a.event_type = 'intercompany-linked-receipt-reversed' AND a.relationship_id = r.relationship_id
    AND a.payload->>'mode' = 'periodic-same-day-void'
    AND a.payload->'retiredVoucherIds' @> jsonb_build_array(v.id)
  WHERE v.company_id = $1 AND v.id = $2 AND v.optional AND v.deleted_at IS NULL
    AND v.voucher_type = 'Payment' AND v.source_module = 'INTERCOMPANY_CONTAINER'
    AND v.posted_by_engine AND v.reversal_of_voucher_id IS NULL
  ON CONFLICT (event_key) DO NOTHING
  RETURNING id`;

// Run in the reversal transaction, scoped to the newly verified event.
// The database guard has already checked the exact held charge generation.
export const recordReversedChargeRemovalsSql = `
  INSERT INTO public.intercompany_audit_events
    (event_key, relationship_id, source_company_id, actor_user_id, event_type, source_reference, payload)
  SELECT 'daybook-retired-charge:' || v.company_id || ':' || v.id,
    r.relationship_id, v.company_id, a.actor_user_id, 'daybook-retired-charge-removed', v.id::text,
    jsonb_build_object('receiptId', r.id, 'tradeId', r.trade_id, 'voucherId', v.id,
      'reversalEventId', a.id, 'destinationCompanyId', v.company_id)
  FROM public.intercompany_audit_events a
  JOIN public.intercompany_destination_receipts r
    ON a.event_key = 'ic-linked-receipt-reversed:' || r.id AND a.relationship_id = r.relationship_id
  CROSS JOIN LATERAL jsonb_array_elements_text(a.payload->'retiredVoucherIds') AS charge(id)
  JOIN public.vouchers v ON v.id = charge.id::integer AND v.company_id = r.destination_company_id
  WHERE a.event_type = 'intercompany-linked-receipt-reversed' AND a.payload->>'mode' = 'periodic-same-day-void'
    AND r.accounting_basis = 'historical-periodic' AND v.optional AND v.deleted_at IS NULL
    AND v.source_module = 'INTERCOMPANY_CONTAINER' AND v.reversal_of_voucher_id IS NULL
    AND a.id = `;

// A permanent void is itself deletion evidence, including reversals made
// before automatic Daybook removal. A temporary hold has no such event.
// Keep the original immutable accounting rows for receipt verification.
function visibleCharge(alias: "v" | "vouchers") {
  return `CASE WHEN ${alias}.optional AND ${alias}.source_module = 'INTERCOMPANY_CONTAINER'
    AND ${alias}.voucher_type IN ('Payment', 'Journal') THEN
    NOT EXISTS (
      SELECT 1 FROM public.intercompany_audit_events removed
      WHERE removed.event_key = 'daybook-retired-charge:' || ${alias}.company_id || ':' || ${alias}.id
        AND removed.source_company_id = ${alias}.company_id AND removed.event_type = 'daybook-retired-charge-removed'
    ) AND NOT EXISTS (
      SELECT 1 FROM public.intercompany_destination_receipts r
      JOIN public.intercompany_audit_events a
        ON a.event_key = 'ic-linked-receipt-reversed:' || r.id
        AND a.relationship_id = r.relationship_id AND a.event_type = 'intercompany-linked-receipt-reversed'
      WHERE r.destination_company_id = ${alias}.company_id AND r.accounting_basis = 'historical-periodic'
        AND a.payload->>'mode' = 'periodic-same-day-void'
        AND a.payload->'retiredVoucherIds' @> jsonb_build_array(${alias}.id)
        AND (r.local_charge_voucher_id = ${alias}.id OR EXISTS (
          SELECT 1 FROM public.intercompany_receipt_local_charge_vouchers c
          JOIN public.intercompany_receipt_local_charge_vouchers first_charge
            ON first_charge.trade_id = c.trade_id AND first_charge.receipt_generation = c.receipt_generation
            AND first_charge.destination_company_id = c.destination_company_id
          WHERE c.voucher_id = ${alias}.id AND c.destination_company_id = r.destination_company_id
            AND c.trade_id = r.trade_id AND first_charge.voucher_id = r.local_charge_voucher_id
        ))
    ) ELSE TRUE END`;
}

export const visibleDaybookChargeSql = visibleCharge("v");
export const visibleVoucherChargeSql = visibleCharge("vouchers");
