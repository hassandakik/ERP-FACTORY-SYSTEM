-- A posted order can own its entries. Keep old journal links valid until revised.
ALTER TABLE public.stock_transfer_vouchers DROP CONSTRAINT stock_transfer_charge_posting_shape,
  ADD CONSTRAINT stock_transfer_charge_posting_shape CHECK (
    (charge_voucher_id IS NULL AND charge_posting IS NULL) OR
    (charge_voucher_id IS NOT NULL AND
     charge_posting IS NOT NULL AND jsonb_typeof(charge_posting) = 'object' AND
     inventory_applied IS TRUE AND workflow_origin = 'stock_transfer_order')
  );

CREATE OR REPLACE FUNCTION public.protect_stock_transfer_charge_posting() RETURNS trigger
LANGUAGE plpgsql SET search_path TO pg_catalog, public AS $$
DECLARE
  old_key integer;
  new_key integer;
  blocked boolean;
BEGIN
  IF TG_TABLE_NAME = 'stock_transfer_vouchers' THEN
    blocked := OLD.charge_voucher_id IS NOT NULL OR COALESCE(OLD.charge_lifecycle->>'status', '') = 'draft';
    IF blocked AND TG_OP = 'UPDATE' THEN
      -- A completed reversal already returned the stock. Only release its header
      -- after verifying the exact correction journal for this company and revision.
      IF OLD.charge_lifecycle->>'status' = 'reversed'
         AND NEW.charge_lifecycle->>'status' = 'finalizing'
         AND (NEW.charge_lifecycle->>'revision')::int = (OLD.charge_lifecycle->>'revision')::int + 1
         AND NEW.inventory_applied IS FALSE AND NEW.charge_voucher_id IS NULL AND NEW.charge_posting IS NULL
         AND (to_jsonb(OLD) - ARRAY['inventory_applied','charge_voucher_id','charge_posting','charge_lifecycle'])
           = (to_jsonb(NEW) - ARRAY['inventory_applied','charge_voucher_id','charge_posting','charge_lifecycle'])
         AND EXISTS (
           SELECT 1 FROM public.vouchers t
           JOIN public.accounting_posting_requests r ON r.company_id=t.company_id
           JOIN public.vouchers j ON j.id=r.voucher_id AND j.company_id=t.company_id
           WHERE t.id=OLD.voucher_id AND t.deleted_at IS NULL AND t.optional IS FALSE
             AND r.source_type='stock-transfer-order-charge-correction'
             AND r.source_id=OLD.id::text || ':' || (OLD.charge_lifecycle->>'revision')
             AND j.id=(OLD.charge_lifecycle->>'lastJournalId')::int
             AND j.source_module='STOCK_TRANSFER_ORDER_CHARGE_CORRECTION'
             AND ((j.deleted_at IS NULL AND j.optional IS FALSE) OR
               (j.deleted_at IS NOT NULL AND j.optional IS TRUE AND EXISTS (
                 SELECT 1 FROM public.audit_log l WHERE l.company_id=t.company_id AND l.record_id=OLD.id
                   AND l.table_name='stock_transfer_charge_lifecycle' AND l.action='archive-matched-charge-pair'
                   AND l.changes->>'returned'=j.id::text AND l.changes->>'posted'=OLD.charge_voucher_id::text
               )))
         )
      THEN RETURN NEW; END IF;
      IF OLD.charge_lifecycle->>'suspending' = pg_current_xact_id()::text
         AND OLD.charge_lifecycle->>'status' = 'posted' AND NEW.charge_lifecycle->>'status' = 'finalizing'
         AND NEW.inventory_applied IS FALSE AND NEW.charge_voucher_id IS NULL AND NEW.charge_posting IS NULL
         AND (to_jsonb(OLD) - ARRAY['inventory_applied','charge_voucher_id','charge_posting','charge_lifecycle'])
           = (to_jsonb(NEW) - ARRAY['inventory_applied','charge_voucher_id','charge_posting','charge_lifecycle'])
         AND ((OLD.charge_voucher_id=OLD.voucher_id AND NOT EXISTS
           (SELECT 1 FROM public.voucher_entries WHERE voucher_id=OLD.voucher_id))
           OR EXISTS (SELECT 1 FROM public.vouchers WHERE id=OLD.charge_voucher_id AND optional AND deleted_at IS NOT NULL))
      THEN RETURN NEW; END IF;
      IF OLD.charge_lifecycle->>'suspending'=pg_current_xact_id()::text
         AND OLD.charge_lifecycle->>'status'='posted' AND NEW.charge_voucher_id=OLD.voucher_id
         AND (to_jsonb(OLD)-'charge_voucher_id')=(to_jsonb(NEW)-'charge_voucher_id')
         AND EXISTS (SELECT 1 FROM public.vouchers WHERE id=OLD.charge_voucher_id AND optional AND deleted_at IS NOT NULL)
      THEN RETURN NEW; END IF;
      -- Only the versioned lifecycle service writes this state column.
      blocked := (to_jsonb(OLD) - 'charge_lifecycle') IS DISTINCT FROM (to_jsonb(NEW) - 'charge_lifecycle');
    END IF;
    IF NOT blocked AND TG_OP = 'UPDATE' AND NEW.charge_voucher_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.vouchers transfer_v
      JOIN public.vouchers journal_v ON journal_v.id = NEW.charge_voucher_id
        AND journal_v.company_id = transfer_v.company_id
        AND journal_v.voucher_date = transfer_v.voucher_date
      WHERE transfer_v.id = NEW.voucher_id AND transfer_v.voucher_type = 'Stock Transfer'
        AND transfer_v.deleted_at IS NULL AND transfer_v.optional IS FALSE
        AND ((journal_v.voucher_type = 'Journal' AND journal_v.source_module = 'STOCK_TRANSFER_ORDER_CHARGES')
          OR (journal_v.id=transfer_v.id AND EXISTS (SELECT 1 FROM public.voucher_entries e
              WHERE e.voucher_id=transfer_v.id GROUP BY e.voucher_id
              HAVING sum(e.debit_amount)=sum(e.credit_amount) AND sum(e.debit_amount)>0)))
        AND journal_v.deleted_at IS NULL AND journal_v.optional IS FALSE
    ) THEN
      RAISE EXCEPTION 'Stock transfer charge journal does not match its source order'
        USING ERRCODE = '23514', CONSTRAINT = 'stock_transfer_charge_posting_scope';
    END IF;
  ELSIF TG_TABLE_NAME = 'stock_transfer_items' THEN
    IF TG_OP <> 'INSERT' THEN old_key := OLD.transfer_id; END IF;
    IF TG_OP <> 'DELETE' THEN new_key := NEW.transfer_id; END IF;
    SELECT EXISTS (SELECT 1 FROM public.stock_transfer_vouchers s
      WHERE s.id IN (old_key, new_key) AND (s.charge_voucher_id IS NOT NULL OR s.charge_lifecycle->>'status' = 'draft')) INTO blocked;
  ELSE
    IF TG_TABLE_NAME = 'voucher_entries' THEN
      IF TG_OP <> 'INSERT' THEN old_key := OLD.voucher_id; END IF;
      IF TG_OP <> 'DELETE' THEN new_key := NEW.voucher_id; END IF;
    ELSE
      old_key := OLD.id;
      IF TG_OP = 'UPDATE' AND OLD.optional IS FALSE AND NEW.optional IS TRUE
        AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
        AND OLD.source_module IN ('STOCK_TRANSFER_ORDER_CHARGES','STOCK_TRANSFER_ORDER_CHARGE_CORRECTION')
        AND (to_jsonb(OLD) - ARRAY['optional','deleted_at']) = (to_jsonb(NEW) - ARRAY['optional','deleted_at'])
        AND EXISTS (
          SELECT 1 FROM public.stock_transfer_vouchers s
          JOIN public.vouchers t ON t.id=s.voucher_id AND t.company_id=OLD.company_id
          JOIN public.accounting_posting_requests r ON r.voucher_id=OLD.id AND r.company_id=t.company_id
          WHERE s.charge_lifecycle->>'suspending'=pg_current_xact_id()::text
            AND s.charge_lifecycle->>'status'='posted' AND s.charge_voucher_id IS NOT NULL
            AND split_part(r.source_id, ':', 1)=s.id::text
            AND (s.charge_voucher_id=OLD.id OR r.source_type='stock-transfer-order-charge-correction')
        ) THEN RETURN NEW; END IF;
    END IF;
    -- Restrict replacements to the transaction holding the order lock.
    IF EXISTS (SELECT 1 FROM public.stock_transfer_vouchers s
      WHERE s.voucher_id=coalesce(old_key,new_key)
        AND s.charge_lifecycle->>'suspending'=pg_current_xact_id()::text
        AND s.charge_lifecycle->>'status'='posted'
        AND (s.charge_voucher_id=s.voucher_id OR EXISTS
          (SELECT 1 FROM public.vouchers j WHERE j.id=s.charge_voucher_id AND j.optional AND j.deleted_at IS NOT NULL)))
    THEN
      IF TG_TABLE_NAME='voucher_entries' THEN
        IF TG_OP='INSERT' THEN RETURN NEW; ELSIF TG_OP='DELETE' THEN RETURN OLD; END IF;
      ELSIF TG_OP='UPDATE' AND (to_jsonb(OLD)-'total_amount')=(to_jsonb(NEW)-'total_amount') THEN RETURN NEW;
      END IF;
    END IF;
    SELECT EXISTS (SELECT 1 FROM public.stock_transfer_vouchers s
      WHERE (s.charge_voucher_id IS NOT NULL OR s.charge_lifecycle->>'status' = 'draft') AND
        (s.voucher_id IN (old_key, new_key) OR s.charge_voucher_id IN (old_key, new_key))) INTO blocked;
    IF NOT blocked THEN
      SELECT EXISTS (SELECT 1 FROM public.vouchers v WHERE v.id IN (old_key, new_key)
        AND v.source_module IN ('STOCK_TRANSFER_ORDER_CHARGE_CORRECTION','STOCK_TRANSFER_ORDER_CHARGES')) INTO blocked;
    END IF;
  END IF;

  IF blocked THEN
    RAISE EXCEPTION 'Posted stock transfer charges cannot be edited or reversed independently'
      USING ERRCODE = '23514', CONSTRAINT = 'stock_transfer_charge_posting_locked';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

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
    WHERE t.company_id=1 AND t.voucher_number='ST-1-2026-000045' AND j.voucher_number='JV-1-2026-001058'
      AND t.voucher_date='2026-12-23' AND j.voucher_date=t.voucher_date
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
           AND count(*) FILTER(WHERE credit_amount=950)=1 AND count(*) FILTER(WHERE credit_amount=43)=1
           FROM public.voucher_entries WHERE voucher_id=j.id)
    FOR UPDATE OF s,t,j;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM public.erp_assert_accounting_date_open(1,'2026-12-23'::date);
  INSERT INTO public.ledger_accounts(company_id,code,name,account_type,sub_type,opening_balance,opening_balance_side,active,is_hidden)
    SELECT 1,'STOCK_IN_HAND','Stock in Hand','Asset','Current Asset',0,'Dr',true,false
    WHERE NOT EXISTS (SELECT 1 FROM public.ledger_accounts WHERE company_id=1
      AND (code='STOCK_IN_HAND' OR lower(trim(name))='stock in hand')) ON CONFLICT DO NOTHING;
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
    AND source_number='JV-1-2026-001058' AND source_type='stock-transfer-order-charges' AND quantity_delta=0;
  UPDATE public.stock_transfer_vouchers SET charge_voucher_id=x.vid WHERE id=x.tid;
  UPDATE public.stock_transfer_vouchers SET charge_lifecycle=x.state || jsonb_build_object('lastJournalId',x.vid,
    'charges',(SELECT jsonb_agg(c || jsonb_build_object('debitAccountId',stock_id))
      FROM jsonb_array_elements(x.state->'charges') c)) WHERE id=x.tid;
  INSERT INTO public.audit_log(company_id,user_id,username,action,table_name,record_id,record_identifier,changes)
    VALUES(1,'migration-0110','ERP','merge-transfer-charges','stock_transfer_charge_lifecycle',x.tid,x.ref,
      jsonb_build_object('archived',x.jid,'transfer',x.vid,'amount',993,'stockAccount',stock_id));
EXCEPTION WHEN SQLSTATE 'EPL01' THEN
  RAISE NOTICE 'Retained transfer charges in locked period';
END;
$repair$;
