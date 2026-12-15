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

export const visibleDaybookChargeSql = `NOT EXISTS (
  SELECT 1 FROM public.intercompany_audit_events removed
  WHERE v.optional AND v.voucher_type = 'Payment' AND v.source_module = 'INTERCOMPANY_CONTAINER'
    AND removed.event_key = 'daybook-retired-charge:' || v.company_id || ':' || v.id
    AND removed.source_company_id = v.company_id AND removed.event_type = 'daybook-retired-charge-removed'
)`;

/** Every voucher Daybook still shows, by id; proves the visibility predicate on its own. */
export const visibleDaybookVoucherIdsSql = `SELECT v.id FROM public.vouchers v WHERE ${visibleDaybookChargeSql} ORDER BY v.id`;
