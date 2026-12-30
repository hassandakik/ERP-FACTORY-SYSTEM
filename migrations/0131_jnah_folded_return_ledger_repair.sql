-- Exact, owner-approved consolidation of the already-folded INV-012014 return.
-- Does not run a data repair during migration. The production startup job invokes
-- the scoped function once, and original ledger rows remain in the audit trail.
CREATE FUNCTION public.ic_jnah_269_expected_vouchers()
RETURNS TABLE(id integer, company_id integer, number text, kind text, day date, amount numeric, source_type text, source_id text)
LANGUAGE sql IMMUTABLE AS $fn$
 VALUES
 (24380,13,'PU-13-2026-000147','Purchase',DATE '2026-12-28',2256.65,'ic-container-source-purchase','269:775'),
 (24381,17,'PU-17-2026-000008','Purchase',DATE '2026-12-28',2256.65,'ic-container-destination','269:775'),
 (24402,13,'JV-13-2026-001048','Journal',DATE '2026-12-28',60.40,'ic-phase3-source-adjustment','13:1064'),
 (24403,13,'JV-13-2026-001049','Journal',DATE '2026-12-28',60.40,'ic-phase3-source-sale','13'),
 (24404,13,'JV-13-2026-001050','Journal',DATE '2026-12-28',120.80,'ic-phase3-source-cost','13'),
 (24405,17,'JV-17-2026-000020','Journal',DATE '2026-12-28',60.40,'ic-phase3-destination-git','13'),
 (24486,13,'JV-13-2026-001057','Journal',DATE '2026-12-29',527.00,'ic-partial-return-source','14'),
 (24487,17,'JV-17-2026-000023','Journal',DATE '2026-12-29',561.59,'ic-partial-return-destination','14'),
 (24586,17,'JV-17-2026-000025','Journal',DATE '2026-12-29',561.59,'ic-return-reopen-git','14'),
 (24587,17,'JV-17-2026-000026','Journal',DATE '2026-12-28',1790.05,'ic-phase5-destination-receipt','269:11d101cd-5bc8-448d-955b-3cdd623632d3')
$fn$;
CREATE FUNCTION public.ic_jnah_269_expected_entries()
RETURNS TABLE(id integer, voucher_id integer, ledger_id integer, supplier_id integer, debit numeric, credit numeric)
LANGUAGE sql IMMUTABLE AS $fn$
 VALUES
 (78888,24380,4896,NULL,2256.65,0),(78889,24380,NULL,82,0,2256.65),
 (78890,24381,4902,NULL,2256.65,0),(78891,24381,NULL,84,0,2256.65),
 (78924,24402,4899,NULL,55,0),(78925,24402,NULL,82,0,55),
 (78926,24402,4899,NULL,5.40,0),(78927,24402,NULL,82,0,5.40),
 (78928,24403,4896,NULL,60.40,0),(78929,24403,4898,NULL,0,60.40),
 (78930,24404,4900,NULL,60.40,0),(78931,24404,4899,NULL,0,60.40),
 (78932,24404,4898,NULL,60.40,0),(78933,24404,4900,NULL,0,60.40),
 (78934,24405,4902,NULL,60.40,0),(78935,24405,NULL,84,0,60.40),
 (79129,24486,NULL,82,527,0),(79130,24486,4896,NULL,0,527),
 (79131,24487,NULL,84,527,0),(79132,24487,3288,NULL,0,561.59),(79133,24487,4328,NULL,34.59,0),
 (79396,24586,3288,NULL,561.59,0),(79397,24586,4902,NULL,0,527),(79398,24586,4328,NULL,0,34.59),
 (79399,24587,3288,NULL,1790.05,0),(79400,24587,4902,NULL,0,1790.05)
$fn$;

CREATE FUNCTION public.ic_jnah_269_exact_scope() RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT current_database()='erp_db_qscj_64lv_e7rz_8744_2lm3'
 AND public.erp_current_company_id()=17 AND public.erp_company_scope_matches(13)
 AND NOT public.erp_company_scope_maintenance_enabled()
 AND public.erp_audit_current_actor()='system:jnah-269-ledger-restatement'
$fn$;

CREATE FUNCTION public.ic_jnah_269_repair_transition_allowed(table_name text, old_row jsonb, new_row jsonb)
RETURNS boolean LANGUAGE plpgsql STABLE AS $fn$
DECLARE audit jsonb; vid integer; rid integer; target numeric; actor text := 'system:jnah-269-ledger-restatement';
BEGIN
 IF current_setting('app.ic_jnah_269_repair',true) IS DISTINCT FROM txid_current()::text THEN RETURN false; END IF;
 IF NOT public.ic_jnah_269_exact_scope() THEN RETURN false; END IF;
 SELECT payload INTO audit FROM public.intercompany_audit_events
 WHERE event_key='ic-jnah-269-folded-repair:v1' AND event_type='ic-jnah-folded-ledger-restatement'
   AND source_company_id=13 AND source_reference='775' AND actor_user_id IS NULL
   AND payload->>'transactionId'=txid_current()::text;
 IF NOT FOUND THEN RETURN false; END IF;
 rid:=(old_row->>'id')::integer;
 IF table_name='vouchers' THEN
   IF NOT audit->'vouchers' @> jsonb_build_array(old_row) THEN RETURN false; END IF;
   IF rid IN (24380,24381) THEN
     RETURN (new_row-ARRAY['total_amount','updated_by'])=(old_row-ARRAY['total_amount','updated_by'])
       AND (new_row->>'total_amount')::numeric=1790.05
       AND (new_row->>'updated_by'=actor OR new_row->>'updated_by' IS NOT DISTINCT FROM old_row->>'updated_by');
   END IF;
   RETURN rid IN (24402,24403,24404,24405,24486,24487,24586)
     AND (new_row-ARRAY['deleted_at','deleted_by','voucher_number','original_voucher_number','updated_by'])=
         (old_row-ARRAY['deleted_at','deleted_by','voucher_number','original_voucher_number','updated_by'])
     AND new_row->>'deleted_at' IS NOT NULL AND new_row->>'deleted_by'=actor
     AND new_row->>'original_voucher_number'=old_row->>'voucher_number'
     AND new_row->>'voucher_number'=(old_row->>'voucher_number')||'~DEL'||rid
     AND (new_row->>'updated_by'=actor OR new_row->>'updated_by' IS NOT DISTINCT FROM old_row->>'updated_by');
 END IF;
 IF table_name<>'voucher_entries' OR rid NOT IN (78888,78889,78890,78891)
   OR NOT audit->'entries' @> jsonb_build_array(old_row) THEN RETURN false; END IF;
 target:=CASE WHEN (old_row->>'debit_amount')::numeric>0 THEN 1790.05 ELSE 0 END;
 RETURN (new_row-ARRAY['debit_amount','credit_amount','transaction_debit_amount','transaction_credit_amount','base_debit_amount','base_credit_amount'])=
        (old_row-ARRAY['debit_amount','credit_amount','transaction_debit_amount','transaction_credit_amount','base_debit_amount','base_credit_amount'])
   AND (new_row->>'debit_amount')::numeric=target AND (new_row->>'credit_amount')::numeric=1790.05-target
   AND (new_row->>'transaction_debit_amount')::numeric=target AND (new_row->>'transaction_credit_amount')::numeric=1790.05-target
   AND (new_row->>'base_debit_amount')::numeric=target AND (new_row->>'base_credit_amount')::numeric=1790.05-target;
END $fn$;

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
     JOIN public.containers c ON c.id=t.physical_container_id AND c.company_id=13 AND c.container_number='INV-012014'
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

-- Exact pre-state checks for the immutable scope and all ten financial rows.
CREATE FUNCTION public.ic_jnah_269_validate_trade() RETURNS integer LANGUAGE plpgsql STABLE AS $fn$
DECLARE relationship integer;
BEGIN
 SELECT t.relationship_id INTO relationship FROM public.intercompany_trades t
 JOIN public.intercompany_destination_receipts r ON r.trade_id=t.id AND r.id=54
 JOIN public.purchase_orders s ON s.id=t.original_supplier_po_id
 JOIN public.purchase_orders d ON d.id=t.destination_po_id
 WHERE t.id=269 AND t.relationship_id=11 AND t.version=4 AND t.state='active' AND t.physical_container_id=775
 AND t.source_company_id=13 AND t.destination_company_id=17
 AND s.id=1064 AND d.id=1065 AND s.company_id=13 AND d.company_id=17
 AND s.supplier_id=82 AND d.supplier_id=84 AND s.voucher_id=24380 AND d.voucher_id=24381
 AND s.currency='USD' AND d.currency='USD' AND s.items_total=1555 AND d.items_total=1555
 AND s.document_charges=235.05 AND d.document_charges=235.05
 AND COALESCE(s.freight,0)+COALESCE(s.surcharge,0)+COALESCE(s.fumigation,0)+COALESCE(s.other_charges,0)-COALESCE(s.discount,0)=0
 AND COALESCE(d.freight,0)+COALESCE(d.surcharge,0)+COALESCE(d.fumigation,0)+COALESCE(d.other_charges,0)-COALESCE(d.discount,0)=0
 AND r.destination_company_id=17 AND r.receipt_voucher_id=24587 AND r.landed_cost=1790.05
 AND r.posting_date=DATE '2026-12-28' AND r.accounting_basis='git' AND r.local_charge_total=0
 AND r.local_charge_voucher_id IS NULL AND public.ic_linked_receipt_is_active(r.id);
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.intercompany_payment_allocations WHERE trade_id=269)
   OR (SELECT count(*) FROM public.intercompany_trade_revisions WHERE trade_id=269)<>3
   OR NOT EXISTS(SELECT 1 FROM public.intercompany_trade_revisions WHERE trade_id=269 AND id=13 AND revision_number=2
      AND kind='line_edit' AND state='completed' AND amount_before=2256.65 AND amount_after=2317.05
      AND posting_date=DATE '2026-12-28' AND posted_voucher_ids @> ARRAY[24402,24403,24404,24405]
      AND cardinality(posted_voucher_ids)=4)
   OR NOT EXISTS(SELECT 1 FROM public.intercompany_trade_revisions WHERE trade_id=269 AND id=14 AND revision_number=3
      AND kind='partial_return' AND state='completed' AND amount_before=2317.05 AND amount_after=1790.05
      AND posting_date=DATE '2026-12-29' AND posted_voucher_ids @> ARRAY[24486,24487] AND cardinality(posted_voucher_ids)=2)
   OR NOT EXISTS(SELECT 1 FROM public.intercompany_trade_revisions WHERE trade_id=269 AND id=18 AND revision_number=4
      AND kind='line_edit' AND state='completed' AND amount_before=2317.05 AND amount_after=1790.05
      AND posting_date=DATE '2026-12-29' AND posted_voucher_ids=ARRAY[24586] AND evidence->>'foldedPartialReturnId'='14')
   OR (SELECT sum(quantity) FROM public.po_line_items WHERE po_id=1064) IS DISTINCT FROM 16::numeric
   OR (SELECT sum(quantity) FROM public.po_line_items WHERE po_id=1065) IS DISTINCT FROM 16::numeric
   OR (SELECT sum(quantity) FROM public.intercompany_destination_receipt_items WHERE receipt_id=54) IS DISTINCT FROM 16::numeric
   OR (SELECT count(*) FROM public.intercompany_destination_receipt_items WHERE receipt_id=54)<>9
   OR (SELECT sum(landed_value) FROM public.intercompany_destination_receipt_items WHERE receipt_id=54) IS DISTINCT FROM 1790.05::numeric
   OR EXISTS(SELECT 1 FROM public.vouchers v WHERE v.reversal_of_voucher_id IN (SELECT id FROM public.ic_jnah_269_expected_vouchers()) AND v.deleted_at IS NULL)
 THEN RAISE EXCEPTION 'JNAH269_REPAIR_TRADE_CHANGED'; END IF;
 RETURN relationship;
END $fn$;

CREATE FUNCTION public.ic_jnah_269_validate_ledger(applied boolean) RETURNS void LANGUAGE plpgsql STABLE AS $fn$
BEGIN
 IF EXISTS(SELECT 1 FROM public.ic_jnah_269_expected_vouchers() x
   LEFT JOIN public.vouchers v ON v.id=x.id AND v.company_id=x.company_id
   WHERE v.id IS NULL OR v.voucher_type<>x.kind OR v.voucher_date<>x.day OR v.effective_date IS NOT NULL
    OR v.currency<>'USD' OR v.optional OR NOT v.posted_by_engine OR v.reversal_of_voucher_id IS NOT NULL
    OR v.total_amount<>CASE WHEN applied AND x.id IN (24380,24381) THEN 1790.05 ELSE x.amount END
    OR CASE WHEN applied AND x.id NOT IN (24380,24381,24587) THEN
       v.deleted_at IS NULL OR v.voucher_number<>x.number||'~DEL'||x.id OR v.original_voucher_number IS DISTINCT FROM x.number
       OR v.deleted_by IS DISTINCT FROM 'system:jnah-269-ledger-restatement'
      ELSE v.deleted_at IS NOT NULL OR v.voucher_number<>x.number OR v.original_voucher_number IS NOT NULL END
    OR (SELECT count(*) FROM public.accounting_posting_requests p WHERE p.voucher_id=x.id AND p.company_id=x.company_id)<>1
    OR NOT EXISTS(SELECT 1 FROM public.accounting_posting_requests p WHERE p.voucher_id=x.id AND p.company_id=x.company_id
       AND p.source_type=x.source_type AND p.source_id=x.source_id))
 OR EXISTS(SELECT 1 FROM public.ic_jnah_269_expected_entries() x
   JOIN public.ic_jnah_269_expected_vouchers() v ON v.id=x.voucher_id
   LEFT JOIN public.voucher_entries e ON e.id=x.id AND e.voucher_id=x.voucher_id AND e.company_id=v.company_id
   WHERE e.id IS NULL OR e.ledger_account_id IS DISTINCT FROM x.ledger_id OR e.supplier_id IS DISTINCT FROM x.supplier_id
   OR e.bank_account_id IS NOT NULL OR e.customer_id IS NOT NULL OR e.employee_id IS NOT NULL
   OR e.factory_supplier_id IS NOT NULL OR e.fixed_asset_id IS NOT NULL
   OR e.transaction_currency IS DISTINCT FROM 'USD' OR e.rate_convention IS DISTINCT FROM 'IDENTITY'
   OR e.historical_exchange_rate IS DISTINCT FROM 1::numeric
   OR e.debit_amount IS DISTINCT FROM CASE WHEN applied AND x.voucher_id IN (24380,24381) AND x.debit>0 THEN 1790.05 ELSE x.debit END
   OR e.credit_amount IS DISTINCT FROM CASE WHEN applied AND x.voucher_id IN (24380,24381) AND x.credit>0 THEN 1790.05 ELSE x.credit END
   OR e.transaction_debit_amount IS DISTINCT FROM e.debit_amount OR e.base_debit_amount IS DISTINCT FROM e.debit_amount
   OR e.transaction_credit_amount IS DISTINCT FROM e.credit_amount OR e.base_credit_amount IS DISTINCT FROM e.credit_amount)
 OR (SELECT count(*) FROM public.voucher_entries e WHERE e.voucher_id IN (SELECT id FROM public.ic_jnah_269_expected_vouchers()))
    <> (SELECT count(*) FROM public.ic_jnah_269_expected_entries())
 THEN RAISE EXCEPTION 'JNAH269_REPAIR_LEDGER_CHANGED'; END IF;
END $fn$;

-- At commit the actual active net per account/supplier must equal the original
-- set, and the exact structural post-state must be present. No partial apply.
CREATE FUNCTION public.ic_jnah_269_assert_repair_commit() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE rel integer;
BEGIN
 IF NOT public.ic_jnah_269_exact_scope() OR NEW.event_key<>'ic-jnah-269-folded-repair:v1'
    OR NEW.payload->>'transactionId' IS DISTINCT FROM txid_current()::text THEN
   RAISE EXCEPTION 'JNAH269_REPAIR_AUTHORIZATION_REQUIRED'; END IF;
 rel:=public.ic_jnah_269_validate_trade();
 IF NEW.relationship_id IS DISTINCT FROM rel OR NEW.source_company_id<>13 OR NEW.source_reference<>'775'
   OR NEW.actor_user_id IS NOT NULL THEN RAISE EXCEPTION 'JNAH269_REPAIR_AUDIT_CHANGED'; END IF;
 PERFORM public.ic_jnah_269_validate_ledger(true);
 IF EXISTS(
   WITH before_net AS (
     SELECT v.company_id,e.ledger_id,e.supplier_id,sum(e.debit-e.credit) AS amount
     FROM public.ic_jnah_269_expected_entries() e JOIN public.ic_jnah_269_expected_vouchers() v ON v.id=e.voucher_id
     GROUP BY 1,2,3
   ), after_net AS (
     SELECT v.company_id,e.ledger_account_id,e.supplier_id,sum(e.debit_amount-e.credit_amount) AS amount
     FROM public.voucher_entries e JOIN public.vouchers v ON v.id=e.voucher_id
     WHERE v.id IN (SELECT id FROM public.ic_jnah_269_expected_vouchers()) AND v.deleted_at IS NULL GROUP BY 1,2,3
   ) SELECT 1 FROM (SELECT * FROM before_net WHERE amount<>0 EXCEPT SELECT * FROM after_net WHERE amount<>0) mismatch
 ) OR EXISTS(
   SELECT 1 FROM public.voucher_entries e JOIN public.vouchers v ON v.id=e.voucher_id
   WHERE v.id IN (24380,24381) AND (e.debit_amount+e.credit_amount)<>1790.05
 ) THEN RAISE EXCEPTION 'JNAH269_REPAIR_NET_CHANGED'; END IF;
 RETURN NEW;
END $fn$;
CREATE CONSTRAINT TRIGGER ic_jnah_269_repair_commit AFTER INSERT ON public.intercompany_audit_events
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.event_type='ic-jnah-folded-ledger-restatement')
 EXECUTE FUNCTION public.ic_jnah_269_assert_repair_commit();

CREATE FUNCTION public.ic_apply_jnah_269_folded_repair() RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE rel integer; snapshot jsonb; actor text := 'system:jnah-269-ledger-restatement';
BEGIN
 IF NOT public.ic_jnah_269_exact_scope() THEN RAISE EXCEPTION 'JNAH269_REPAIR_WRONG_SCOPE'; END IF;
 -- Serializes concurrent deploys and ordinary linked trade work.
 PERFORM pg_advisory_xact_lock(741235,13);
 PERFORM pg_advisory_xact_lock(741235,17);
 IF EXISTS(SELECT 1 FROM public.intercompany_audit_events WHERE event_key='ic-jnah-269-folded-repair:v1') THEN
   RETURN 'already-applied'; END IF;
 PERFORM id FROM public.intercompany_trades WHERE id=269 FOR UPDATE;
 PERFORM id FROM public.purchase_orders WHERE id IN (1064,1065) ORDER BY id FOR UPDATE;
 PERFORM id FROM public.vouchers WHERE id IN (SELECT id FROM public.ic_jnah_269_expected_vouchers()) ORDER BY id FOR UPDATE;
 PERFORM id FROM public.voucher_entries WHERE voucher_id IN (SELECT id FROM public.ic_jnah_269_expected_vouchers()) ORDER BY id FOR UPDATE;
 rel:=public.ic_jnah_269_validate_trade();
 PERFORM public.ic_jnah_269_validate_ledger(false);
 PERFORM public.erp_assert_accounting_date_open(c,DATE '2026-12-28') FROM unnest(ARRAY[13,17]) c;
 PERFORM public.erp_assert_management_date_open(c,DATE '2026-12-28') FROM unnest(ARRAY[13,17]) c;
 snapshot:=jsonb_build_object('transactionId',txid_current()::text,'tradeId',269,'receiptId',54,
   'targetAmount','1790.05','reason','Approved folded supplier-return ledger restatement; no new vouchers or stock changes',
   'vouchers',(SELECT jsonb_agg(to_jsonb(v) ORDER BY id) FROM public.vouchers v WHERE id IN (SELECT id FROM public.ic_jnah_269_expected_vouchers())),
   'entries',(SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM public.voucher_entries e WHERE voucher_id IN (SELECT id FROM public.ic_jnah_269_expected_vouchers())));
 INSERT INTO public.intercompany_audit_events(event_key,relationship_id,source_company_id,event_type,source_reference,payload)
 VALUES('ic-jnah-269-folded-repair:v1',rel,13,'ic-jnah-folded-ledger-restatement','775',snapshot);
 PERFORM set_config('app.ic_jnah_269_repair',txid_current()::text,true);
 UPDATE public.voucher_entries SET
   debit_amount=CASE WHEN debit_amount>0 THEN 1790.05 ELSE 0 END,
   credit_amount=CASE WHEN credit_amount>0 THEN 1790.05 ELSE 0 END,
   transaction_debit_amount=CASE WHEN debit_amount>0 THEN 1790.05 ELSE 0 END,
   transaction_credit_amount=CASE WHEN credit_amount>0 THEN 1790.05 ELSE 0 END,
   base_debit_amount=CASE WHEN debit_amount>0 THEN 1790.05 ELSE 0 END,
   base_credit_amount=CASE WHEN credit_amount>0 THEN 1790.05 ELSE 0 END
 WHERE id IN (78888,78889,78890,78891);
 UPDATE public.vouchers SET total_amount=1790.05,updated_by=actor WHERE id IN (24380,24381);
 UPDATE public.vouchers SET deleted_at=clock_timestamp(),deleted_by=actor,updated_by=actor,
   original_voucher_number=voucher_number,voucher_number=voucher_number||'~DEL'||id
 WHERE id IN (24402,24403,24404,24405,24486,24487,24586);
 PERFORM public.ic_jnah_269_validate_ledger(true);
 RETURN 'applied';
END $fn$;

CREATE FUNCTION public.ic_guard_jnah_269_repair_history() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE old_vid integer; new_vid integer; ids integer[] := ARRAY[24402,24403,24404,24405,24486,24487,24586];
BEGIN
 IF TG_TABLE_NAME='vouchers' THEN
   IF TG_OP<>'INSERT' THEN old_vid:=OLD.id; END IF;
   IF TG_OP<>'DELETE' THEN new_vid:=NEW.id; END IF;
 ELSE
   IF TG_OP<>'INSERT' THEN old_vid:=OLD.voucher_id; END IF;
   IF TG_OP<>'DELETE' THEN new_vid:=NEW.voucher_id; END IF;
 END IF;
 IF (old_vid=ANY(ids) OR new_vid=ANY(ids)) AND EXISTS(SELECT 1 FROM public.intercompany_audit_events
   WHERE event_key='ic-jnah-269-folded-repair:v1') THEN
   IF TG_OP='UPDATE' AND public.ic_jnah_269_repair_transition_allowed(TG_TABLE_NAME,to_jsonb(OLD),to_jsonb(NEW))
   THEN RETURN NEW; END IF;
   RAISE EXCEPTION 'Restated JNAH adjustment history is immutable';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
CREATE TRIGGER ic_jnah_269_voucher_history_guard BEFORE UPDATE OR DELETE ON public.vouchers
 FOR EACH ROW EXECUTE FUNCTION public.ic_guard_jnah_269_repair_history();
CREATE TRIGGER ic_jnah_269_entry_history_guard BEFORE INSERT OR UPDATE OR DELETE ON public.voucher_entries
 FOR EACH ROW EXECUTE FUNCTION public.ic_guard_jnah_269_repair_history();
