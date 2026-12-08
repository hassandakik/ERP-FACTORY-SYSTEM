CREATE OR REPLACE FUNCTION public.properties_guard_child_credit()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE e RECORD; h RECORD; r jsonb; wanted integer; amount numeric; ids integer[]; booked date;
BEGIN
 SELECT * INTO e FROM public.properties_purchasing_enrollments WHERE erp_company_id=OLD.company_id;
 IF NOT FOUND THEN RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Cannot remove enrolled child settings'; END IF;
 wanted:=e.new_child_credit_account_id;
 IF e.former_parent_company_id IS NOT NULL THEN
   SELECT * INTO h FROM public.intercompany_audit_events a WHERE a.event_type='properties-parent-credit-handover-committed'
    AND a.event_key='properties-parent-credit-handover:v1:'||e.properties_company_id||':'||e.former_parent_company_id
    AND a.source_company_id=e.properties_company_id;
   IF FOUND THEN
     SELECT value INTO r FROM jsonb_array_elements(h.payload->'rows') WHERE value->>'companyId'=e.erp_company_id::text;
     IF r IS NULL OR h.payload->>'committed' IS DISTINCT FROM 'true' OR h.payload->>'productionActivationAuthorized' IS DISTINCT FROM 'false'
       OR h.payload->>'database' IS DISTINCT FROM current_database()
       OR r->>'originalChildAccountId' IS DISTINCT FROM e.former_child_credit_account_id::text
       OR r->>'formerReceivableId' IS DISTINCT FROM e.former_parent_receivable_account_id::text
       OR r->>'unusedChildAccountId' IS DISTINCT FROM e.new_child_credit_account_id::text
       OR r->>'propertiesReceivableId' IS DISTINCT FROM e.new_parent_receivable_account_id::text
       OR r->>'formerParentId' IS DISTINCT FROM e.former_parent_company_id::text
       OR r->>'propertiesId' IS DISTINCT FROM e.properties_company_id::text
       OR NOT EXISTS(SELECT 1 FROM public.intercompany_account_links l WHERE l.id=(r->>'effectiveLinkId')::integer AND l.active
         AND l.source_company_id=e.properties_company_id AND l.source_ledger_account_id=e.new_parent_receivable_account_id
         AND l.dest_company_id=e.erp_company_id AND l.dest_ledger_account_id=e.former_child_credit_account_id)
       THEN RAISE EXCEPTION 'Invalid audited parent credit handover'; END IF;
     IF OLD.parent_credit_account_id IS DISTINCT FROM e.former_child_credit_account_id THEN
       amount:=(r->>'carryBalance')::numeric; booked:=(h.payload->>'effectiveDate')::date;
       SELECT COALESCE(array_agg(value::integer ORDER BY ord),ARRAY[]::integer[]) INTO ids FROM jsonb_array_elements_text(r->'postedVoucherIds') WITH ORDINALITY a(value,ord);
       IF amount IS NULL OR booked IS NULL OR (amount=0 AND cardinality(ids)<>0) OR (amount<>0 AND (cardinality(ids)<>2
         OR public.properties_historical_signed_pair_ok(ids[1],e.former_parent_company_id,booked,'Journal',amount,'ledger',(h.payload#>>'{clearing,formerId}')::integer,'ledger',e.former_parent_receivable_account_id) IS DISTINCT FROM TRUE
         OR public.properties_historical_signed_pair_ok(ids[2],e.properties_company_id,booked,'Journal',amount,'ledger',e.new_parent_receivable_account_id,'ledger',(h.payload#>>'{clearing,propertiesId}')::integer) IS DISTINCT FROM TRUE))
         THEN RAISE EXCEPTION 'Credit handover journals do not reconcile'; END IF;
     END IF;
     wanted:=e.former_child_credit_account_id;
   END IF;
 END IF;
 IF NEW.company_id<>OLD.company_id OR NEW.parent_credit_account_id IS DISTINCT FROM wanted THEN
   RAISE EXCEPTION 'Cannot repoint enrolled parent credit account';
 END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.properties_historical_posted_voucher(vid integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
 SELECT vid IS NOT NULL AND (EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-historical-otw-converted'
    AND e.payload#>'{manifest,postedVoucherIds}' @> jsonb_build_array(vid))
 OR EXISTS(SELECT 1 FROM public.intercompany_trade_revisions r WHERE r.state='completed' AND vid=ANY(r.posted_voucher_ids) AND public.properties_historical_trade_origin(r.trade_id))
 OR EXISTS(SELECT 1 FROM public.intercompany_destination_receipts d WHERE d.local_charge_voucher_id=vid)
 OR EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-parent-credit-handover-committed' AND e.payload->'postedVoucherIds' @> jsonb_build_array(vid))
 OR EXISTS(SELECT 1 FROM public.intercompany_audit_events e WHERE e.event_type='properties-historical-freight-account-handover'
   AND (e.payload->'postedVoucherIds' @> jsonb_build_array(vid) OR e.payload->'originalVoucherIds' @> jsonb_build_array(vid))))
$function$;
