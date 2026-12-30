-- Restores the 0129 scope of the reviewed receipt amendment guard. 0131 added a
-- join that limited it to container INV-012014, so every other linked trade was
-- refused. All other conditions, and the separate INV-012014 repair rule, stay.
-- Changes no data.
CREATE OR REPLACE FUNCTION public.ic_receipt_amendment_transition_allowed(table_name text, old_row jsonb, new_row jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE AS $fn$
DECLARE e public.intercompany_audit_events%ROWTYPE; tr jsonb; leg jsonb; vid integer;
DECLARE old_amount numeric; new_amount numeric; is_original boolean; row_company integer;
BEGIN
 IF public.ic_jnah_269_repair_transition_allowed(table_name,old_row,new_row) THEN RETURN true; END IF;
 e:=public.ic_receipt_amendment_context(current_setting('app.ic_receipt_amendment_event_id',true));
 IF e.id IS NULL OR table_name NOT IN ('vouchers','voucher_entries') THEN RETURN false; END IF;
 vid:=CASE WHEN table_name='vouchers' THEN (old_row->>'id')::integer ELSE (old_row->>'voucher_id')::integer END;
 row_company:=(old_row->>'company_id')::integer;
 SELECT x INTO tr FROM jsonb_array_elements(e.payload->'ledgerTransitions') x WHERE (x#>>'{before,id}')::integer=vid;
 IF NOT FOUND OR (tr#>>'{before,companyId}')::integer IS DISTINCT FROM row_company
   OR new_row->>'company_id' IS DISTINCT FROM old_row->>'company_id' THEN RETURN false; END IF;
 is_original:=tr#>>'{after,deletedAt}' IS NULL;
 IF is_original THEN
   IF NOT EXISTS(
     SELECT 1 FROM public.intercompany_trades t
     JOIN public.intercompany_destination_receipts r ON r.trade_id=t.id AND r.id::text=e.payload->>'receiptId'
     JOIN public.purchase_orders s ON s.id=t.original_supplier_po_id
     JOIN public.purchase_orders d ON d.id=t.destination_po_id
     WHERE t.id::text=e.payload->>'tradeId' AND vid IN(s.voucher_id,d.voucher_id,r.receipt_voucher_id)
   ) THEN RETURN false; END IF;
 ELSE
   IF table_name<>'vouchers' OR NOT EXISTS(
     SELECT 1 FROM public.intercompany_trade_revisions r WHERE r.trade_id::text=e.payload->>'tradeId'
     AND r.state='completed' AND vid=ANY(r.posted_voucher_ids)
     AND r.kind IN ('line_edit','partial_return')
   ) THEN RETURN false; END IF;
 END IF;
 IF table_name='vouchers' THEN
   IF old_row->>'deleted_at' IS NOT NULL OR old_row->>'optional'<>'false'
     OR old_row->>'currency'<>'USD' OR old_row->>'reversal_of_voucher_id' IS NOT NULL
     OR old_row->>'voucher_number' IS DISTINCT FROM tr#>>'{before,voucherNumber}'
     OR old_row->>'voucher_date' IS DISTINCT FROM tr#>>'{before,voucherDate}'
     OR (old_row->>'total_amount')::numeric IS DISTINCT FROM (tr#>>'{before,totalAmount}')::numeric THEN RETURN false; END IF;
   IF is_original THEN
     RETURN (new_row-ARRAY['total_amount','updated_by'])=(old_row-ARRAY['total_amount','updated_by'])
       AND (new_row->>'total_amount')::numeric=(e.payload->>'amendedTotal')::numeric
       AND new_row->>'updated_by'=e.actor_user_id;
   END IF;
   RETURN (new_row-ARRAY['deleted_at','deleted_by','voucher_number','original_voucher_number'])=
      (old_row-ARRAY['deleted_at','deleted_by','voucher_number','original_voucher_number'])
      AND new_row->>'deleted_at' IS NOT NULL AND new_row->>'deleted_by'=e.actor_user_id
      AND new_row->>'original_voucher_number'=COALESCE(old_row->>'original_voucher_number',old_row->>'voucher_number')
      AND new_row->>'voucher_number'=left(old_row->>'voucher_number',100-length('~DEL'||vid))||'~DEL'||vid
      AND new_row->>'voucher_number'=tr#>>'{after,voucherNumber}';
 END IF;
 SELECT x INTO leg FROM jsonb_array_elements(tr->'entries') x WHERE (x#>>'{before,id}')::integer=(old_row->>'id')::integer;
 IF NOT is_original OR NOT FOUND OR old_row->>'transaction_currency'<>'USD' OR old_row->>'rate_convention'<>'IDENTITY'
   OR (old_row->>'historical_exchange_rate')::numeric<>1
   OR (old_row->>'debit_amount')::numeric IS DISTINCT FROM (leg#>>'{before,debitAmount}')::numeric
   OR (old_row->>'credit_amount')::numeric IS DISTINCT FROM (leg#>>'{before,creditAmount}')::numeric
   OR new_row->>'voucher_id' IS DISTINCT FROM old_row->>'voucher_id'
   OR old_row->>'bank_account_id' IS NOT NULL OR old_row->>'customer_id' IS NOT NULL
   OR old_row->>'employee_id' IS NOT NULL OR old_row->>'fixed_asset_id' IS NOT NULL OR old_row->>'factory_supplier_id' IS NOT NULL
   OR (old_row->>'ledger_account_id' IS NULL)=(old_row->>'supplier_id' IS NULL)
 THEN RETURN false; END IF;
 old_amount:=greatest((old_row->>'debit_amount')::numeric,(old_row->>'credit_amount')::numeric);
 new_amount:=(e.payload->>'amendedTotal')::numeric;
 RETURN old_amount>0 AND new_amount>0
   AND (new_row-ARRAY['debit_amount','credit_amount','transaction_debit_amount','transaction_credit_amount','base_debit_amount','base_credit_amount'])=
       (old_row-ARRAY['debit_amount','credit_amount','transaction_debit_amount','transaction_credit_amount','base_debit_amount','base_credit_amount'])
   AND (new_row->>'debit_amount')::numeric=CASE WHEN (old_row->>'debit_amount')::numeric>0 THEN new_amount ELSE 0 END
   AND (new_row->>'credit_amount')::numeric=CASE WHEN (old_row->>'credit_amount')::numeric>0 THEN new_amount ELSE 0 END
   AND (new_row->>'transaction_debit_amount')::numeric=(new_row->>'debit_amount')::numeric
   AND (new_row->>'transaction_credit_amount')::numeric=(new_row->>'credit_amount')::numeric
   AND (new_row->>'base_debit_amount')::numeric=(new_row->>'debit_amount')::numeric
   AND (new_row->>'base_credit_amount')::numeric=(new_row->>'credit_amount')::numeric;
END $fn$;
