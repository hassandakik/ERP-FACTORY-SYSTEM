-- This order already received the value. Move only its accounting projection.
DO $repair$
DECLARE
  x record;
  stock_id integer;
BEGIN
  -- Match the locked order's tenant for this transaction only.
  PERFORM set_config('app.current_company_id','1',true);
  SELECT s.id AS tid,t.id AS vid,j.id AS jid,t.voucher_number AS ref,s.charge_lifecycle AS state
    INTO x FROM public.stock_transfer_vouchers s
    JOIN public.vouchers t ON t.id=s.voucher_id
    JOIN public.vouchers j ON j.id=s.charge_voucher_id AND j.company_id=t.company_id
    JOIN public.accounting_posting_requests r ON r.voucher_id=j.id AND r.company_id=t.company_id
    WHERE t.company_id=1 AND t.voucher_number='ST-1-2026-000046' AND j.voucher_number='JV-1-2026-001057'
      AND t.voucher_date='2026-12-23' AND j.voucher_date=t.voucher_date
      AND t.voucher_type='Stock Transfer' AND j.voucher_type='Journal'
      AND s.inventory_applied AND j.total_amount=993
      AND (SELECT sum(value_moved) FROM public.stock_transfer_items WHERE transfer_id=s.id)=40807.10
      AND (SELECT sum((c->>'amountUsd')::numeric) FROM jsonb_array_elements(s.charge_lifecycle->'charges') c)=993
      AND t.deleted_at IS NULL AND j.deleted_at IS NULL AND NOT t.optional AND NOT j.optional
      AND j.source_module='STOCK_TRANSFER_ORDER_CHARGES' AND r.source_type='stock-transfer-order-charges'
      AND split_part(r.source_id,':',1)=s.id::text AND s.charge_lifecycle->>'status'='posted'
      AND (s.charge_lifecycle->>'lastJournalId')::int=j.id
      AND NOT EXISTS (SELECT 1 FROM public.voucher_entries WHERE voucher_id=t.id)
      AND NOT EXISTS (SELECT 1 FROM public.stock_transfer_items WHERE transfer_id=s.id AND value_moved IS NULL)
      AND (SELECT sum(value_delta) FROM public.inventory_value_movements
           WHERE company_id=1 AND source_number=j.voucher_number AND source_id=s.id::text
             AND source_type='stock-transfer-order-charges' AND quantity_delta=0)=993
      AND (SELECT count(*)=3 AND sum(debit_amount)=993 AND sum(credit_amount)=993
           AND count(*) FILTER(WHERE ledger_account_id=5000 AND credit_amount=950)=1 AND count(*) FILTER(WHERE ledger_account_id=5001 AND credit_amount=43)=1
           FROM public.voucher_entries WHERE voucher_id=j.id)
    FOR UPDATE OF s,t,j;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM public.erp_assert_accounting_date_open(1,'2026-12-23'::date);
  SELECT min(id) INTO stock_id FROM public.ledger_accounts WHERE company_id=1
    AND (code='STOCK_IN_HAND' OR (lower(trim(name))='stock in hand' AND code NOT IN ('SP-STOCK','RETAIL-INVENTORY')))
    HAVING count(*)=1 AND bool_and(active AND deleted_at IS NULL AND lower(account_type) IN ('asset','assets','current asset'));
  IF stock_id IS NULL THEN RETURN; END IF;
  UPDATE public.stock_transfer_vouchers SET charge_lifecycle=x.state ||
    jsonb_build_object('suspending',pg_current_xact_id()::text) WHERE id=x.tid;
  UPDATE public.vouchers SET optional=true,deleted_at=now() WHERE id=x.jid;
  INSERT INTO public.voucher_entries(voucher_id,company_id,ledger_account_id,debit_amount,credit_amount,narration,
    transaction_currency,transaction_debit_amount,transaction_credit_amount,base_debit_amount,base_credit_amount,
    historical_exchange_rate,rate_convention)
    SELECT x.vid,1,CASE WHEN debit_amount>0 THEN stock_id ELSE ledger_account_id END,debit_amount,credit_amount,narration,
      transaction_currency,transaction_debit_amount,transaction_credit_amount,base_debit_amount,base_credit_amount,
      historical_exchange_rate,rate_convention FROM public.voucher_entries WHERE voucher_id=x.jid ORDER BY id;
  UPDATE public.vouchers SET total_amount=(SELECT sum(value_moved) FROM public.stock_transfer_items WHERE transfer_id=x.tid)+993
    WHERE id=x.vid;
  UPDATE public.inventory_value_movements SET source_number=x.ref WHERE company_id=1 AND source_id=x.tid::text
    AND source_number='JV-1-2026-001057' AND source_type='stock-transfer-order-charges' AND quantity_delta=0;
  UPDATE public.stock_transfer_vouchers SET charge_voucher_id=x.vid WHERE id=x.tid;
  UPDATE public.stock_transfer_vouchers SET charge_lifecycle=x.state || jsonb_build_object('lastJournalId',x.vid,
    'charges',(SELECT jsonb_agg(c || jsonb_build_object('debitAccountId',stock_id))
      FROM jsonb_array_elements(x.state->'charges') c)) WHERE id=x.tid;
  INSERT INTO public.audit_log(company_id,user_id,username,action,table_name,record_id,record_identifier,changes)
    VALUES(1,'migration-0111','ERP','merge-transfer-charges','stock_transfer_charge_lifecycle',x.tid,x.ref,
      jsonb_build_object('archived',x.jid,'transfer',x.vid,'amount',993,'stockAccount',stock_id));
EXCEPTION WHEN SQLSTATE 'EPL01' THEN
  RAISE NOTICE 'Retained transfer charges in locked period';
END;
$repair$;
