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
        AND journal_v.voucher_type = 'Journal' AND journal_v.source_module = 'STOCK_TRANSFER_ORDER_CHARGES'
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
          SELECT 1 FROM public.audit_log l
          WHERE l.company_id=OLD.company_id AND l.table_name='stock_transfer_charge_lifecycle'
            AND l.action='archive-matched-charge-pair' AND l.changes->>'transaction'=pg_current_xact_id()::text
            AND OLD.id::text IN (l.changes->>'posted',l.changes->>'returned')
            AND l.user_id='migration-0107' AND l.record_identifier='ST-1-2026-000046'
          UNION ALL
          SELECT 1 FROM public.stock_transfer_vouchers s
          JOIN public.vouchers t ON t.id=s.voucher_id AND t.company_id=OLD.company_id
          JOIN public.accounting_posting_requests r ON r.voucher_id=OLD.id AND r.company_id=t.company_id
          WHERE s.charge_lifecycle->>'suspending'=pg_current_xact_id()::text
            AND s.charge_lifecycle->>'status'='posted' AND s.charge_voucher_id IS NOT NULL
            AND split_part(r.source_id, ':', 1)=s.id::text
            AND (s.charge_voucher_id=OLD.id OR r.source_type='stock-transfer-order-charge-correction')
        ) THEN RETURN NEW; END IF;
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

-- One-time repair of the reported pair. A different transfer, a partial
-- correction, or an already retired voucher must never be touched.
DO $repair$
DECLARE
  pair record;
  affected integer;
BEGIN
  SELECT t.company_id, s.id AS transfer_id, t.voucher_number, a.id AS posted, b.id AS returned
  INTO pair
  FROM public.vouchers t
  JOIN public.stock_transfer_vouchers s ON s.voucher_id=t.id
  JOIN public.accounting_posting_requests pa ON pa.company_id=t.company_id
    AND pa.source_type='stock-transfer-order-charges' AND split_part(pa.source_id, ':', 1)=s.id::text
  JOIN public.vouchers a ON a.id=pa.voucher_id AND a.company_id=t.company_id
  JOIN public.accounting_posting_requests pb ON pb.company_id=t.company_id
    AND pb.source_type='stock-transfer-order-charge-correction'
    AND split_part(pb.source_id, ':', 1)=s.id::text
  JOIN public.vouchers b ON b.id=pb.voucher_id AND b.company_id=t.company_id
  WHERE t.id=24082 AND t.voucher_number='ST-1-2026-000046' AND t.deleted_at IS NULL
    AND t.voucher_type='Stock Transfer' AND s.workflow_origin='stock_transfer_order'
    AND a.voucher_date=DATE '2026-12-23' AND b.voucher_date=a.voucher_date
    AND a.source_module='STOCK_TRANSFER_ORDER_CHARGES' AND b.source_module='STOCK_TRANSFER_ORDER_CHARGE_CORRECTION'
    AND b.description='Stock Transfer Order charge reversal - ' || t.voucher_number
    AND a.voucher_type='Journal' AND b.voucher_type='Journal'
    AND a.deleted_at IS NULL AND b.deleted_at IS NULL AND NOT a.optional AND NOT b.optional
    AND a.currency='USD' AND b.currency='USD'
    AND a.id<b.id AND NOT EXISTS (
      SELECT 1 FROM public.accounting_posting_requests r WHERE r.company_id=t.company_id
        AND r.voucher_id>a.id AND r.voucher_id<b.id AND split_part(r.source_id, ':', 1)=s.id::text
        AND r.source_type IN ('stock-transfer-order-charges','stock-transfer-order-charge-correction')
    )
    AND EXISTS (SELECT 1 FROM public.voucher_entries e WHERE e.company_id=t.company_id
      AND e.voucher_id=a.id AND e.ledger_account_id=5000 HAVING sum(e.credit_amount)=950)
    AND NOT EXISTS (
      SELECT 1 FROM public.voucher_entries e WHERE e.voucher_id IN (a.id,b.id)
      GROUP BY e.company_id,e.ledger_account_id,e.transaction_currency
      HAVING e.company_id<>t.company_id OR e.ledger_account_id IS NULL
        OR sum(coalesce(e.debit_amount,0)-coalesce(e.credit_amount,0))<>0
        OR sum(coalesce(e.base_debit_amount,0)-coalesce(e.base_credit_amount,0))<>0
        OR sum(coalesce(e.transaction_debit_amount,0)-coalesce(e.transaction_credit_amount,0))<>0
    )
  FOR UPDATE OF t,s,a,b;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM public.erp_assert_accounting_date_open(pair.company_id, DATE '2026-12-23');
  INSERT INTO public.audit_log(company_id,user_id,username,action,table_name,record_id,record_identifier,changes)
  VALUES(pair.company_id,'migration-0107','ERP','archive-matched-charge-pair','stock_transfer_charge_lifecycle',
    pair.transfer_id,pair.voucher_number,jsonb_build_object('transaction',pg_current_xact_id()::text,'posted',pair.posted,'returned',pair.returned));
  UPDATE public.vouchers SET optional=true, deleted_at=now()
    WHERE company_id=pair.company_id AND id IN (pair.posted,pair.returned);
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected<>2 THEN RAISE EXCEPTION 'Both transfer journals must be archived together'; END IF;
EXCEPTION WHEN SQLSTATE 'EPL01' THEN
  RAISE NOTICE 'Transfer charge pair retained in a closed period';
END
$repair$;

-- Remove the transaction-scoped repair exception before committing.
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
        AND journal_v.voucher_type = 'Journal' AND journal_v.source_module = 'STOCK_TRANSFER_ORDER_CHARGES'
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
