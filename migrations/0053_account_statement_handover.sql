-- Audited statement handover. An account whose history includes protected
-- cutover vouchers cannot be moved by rewriting entries. Its original ledger,
-- vouchers and entries stay in the posting company; the destination receives
-- one same-date mirror per original voucher against a verified clearing pair,
-- and the original company receives the same-date reversal. Nothing existing
-- is updated or deleted by this file.
CREATE TABLE public.account_statement_handovers (
 id serial PRIMARY KEY,
 source_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
 destination_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
 original_account_id integer NOT NULL UNIQUE REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
 successor_account_id integer NOT NULL UNIQUE REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
 original_customer_id integer UNIQUE REFERENCES public.customers(id) ON DELETE RESTRICT,
 successor_customer_id integer UNIQUE REFERENCES public.customers(id) ON DELETE RESTRICT,
 source_clearing_account_id integer NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
 destination_clearing_account_id integer NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
 review_digest varchar(64) NOT NULL CHECK(review_digest ~ '^[0-9a-f]{64}$'),
 handover_date date NOT NULL,
 actor_user_id text NOT NULL,
 receipt jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(source_company_id<>destination_company_id),
 CHECK(original_account_id<>successor_account_id),
 CHECK((original_customer_id IS NULL)=(successor_customer_id IS NULL))
);
CREATE INDEX account_statement_handovers_source_idx ON public.account_statement_handovers(source_company_id);
CREATE INDEX account_statement_handovers_destination_idx ON public.account_statement_handovers(destination_company_id);

CREATE TABLE public.account_statement_handover_vouchers (
 handover_id integer NOT NULL REFERENCES public.account_statement_handovers(id) ON DELETE RESTRICT,
 source_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
 destination_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
 role text NOT NULL CHECK(role IN('opening','mirror')),
 source_voucher_id integer REFERENCES public.vouchers(id) ON DELETE RESTRICT,
 reversal_voucher_id integer NOT NULL UNIQUE REFERENCES public.vouchers(id) ON DELETE RESTRICT,
 mirror_voucher_id integer NOT NULL UNIQUE REFERENCES public.vouchers(id) ON DELETE RESTRICT,
 UNIQUE(handover_id,source_voucher_id),
 CHECK((role='opening')=(source_voucher_id IS NULL))
);
CREATE UNIQUE INDEX account_statement_handover_one_opening ON public.account_statement_handover_vouchers(handover_id) WHERE role='opening';
CREATE INDEX account_statement_handover_vouchers_source_idx ON public.account_statement_handover_vouchers(source_voucher_id);

-- Freight changes on immutable legacy (pre-cutover) POs: the PO row and its
-- original vouchers stay as booked; each reviewed change is a delta journal.
CREATE TABLE public.historical_po_freight_adjustments (
 id serial PRIMARY KEY,
 po_id integer NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
 po_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
 properties_company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
 handover_id integer NOT NULL REFERENCES public.account_statement_handovers(id) ON DELETE RESTRICT,
 sequence integer NOT NULL CHECK(sequence>0),
 freight_before numeric(15,2) NOT NULL CHECK(freight_before>=0),
 freight_after numeric(15,2) NOT NULL CHECK(freight_after>=0),
 child_voucher_id integer NOT NULL UNIQUE REFERENCES public.vouchers(id) ON DELETE RESTRICT,
 properties_voucher_id integer NOT NULL UNIQUE REFERENCES public.vouchers(id) ON DELETE RESTRICT,
 posting_date date NOT NULL,
 request_fingerprint varchar(64) NOT NULL UNIQUE CHECK(request_fingerprint ~ '^[0-9a-f]{64}$'),
 reason text NOT NULL CHECK(length(btrim(reason))>=5),
 document_evidence text NOT NULL CHECK(length(btrim(document_evidence))>=5),
 actor_user_id text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(po_id,sequence),
 CHECK(freight_before<>freight_after),
 CHECK(po_company_id<>properties_company_id)
);

ALTER TABLE public.account_statement_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_statement_handovers FORCE ROW LEVEL SECURITY;
CREATE POLICY account_statement_handovers_scope ON public.account_statement_handovers
 USING (public.erp_company_scope_matches(source_company_id) OR public.erp_company_scope_matches(destination_company_id))
 WITH CHECK (public.erp_company_scope_matches(source_company_id) AND public.erp_company_scope_matches(destination_company_id));
ALTER TABLE public.account_statement_handover_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_statement_handover_vouchers FORCE ROW LEVEL SECURITY;
CREATE POLICY account_statement_handover_vouchers_scope ON public.account_statement_handover_vouchers
 USING (public.erp_company_scope_matches(source_company_id) OR public.erp_company_scope_matches(destination_company_id))
 WITH CHECK (public.erp_company_scope_matches(source_company_id) AND public.erp_company_scope_matches(destination_company_id));
ALTER TABLE public.historical_po_freight_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historical_po_freight_adjustments FORCE ROW LEVEL SECURITY;
CREATE POLICY historical_po_freight_adjustments_scope ON public.historical_po_freight_adjustments
 USING (public.erp_company_scope_matches(po_company_id) OR public.erp_company_scope_matches(properties_company_id))
 WITH CHECK (public.erp_company_scope_matches(po_company_id) AND public.erp_company_scope_matches(properties_company_id));

CREATE TRIGGER account_statement_handovers_immutable BEFORE UPDATE OR DELETE ON public.account_statement_handovers
 FOR EACH ROW EXECUTE FUNCTION public.properties_cutover_immutable_history();
CREATE TRIGGER account_statement_handover_vouchers_immutable BEFORE UPDATE OR DELETE ON public.account_statement_handover_vouchers
 FOR EACH ROW EXECUTE FUNCTION public.properties_cutover_immutable_history();
CREATE TRIGGER historical_po_freight_adjustments_immutable BEFORE UPDATE OR DELETE ON public.historical_po_freight_adjustments
 FOR EACH ROW EXECUTE FUNCTION public.properties_cutover_immutable_history();

-- A handed-over original keeps its statement exactly as reconciled: no new,
-- changed or removed line may land on it, and the paired handover journals are
-- corrected only by a new reviewed entry, never edited.
CREATE FUNCTION public.account_statement_handover_entry_guard()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP<>'INSERT' AND (
      EXISTS(SELECT 1 FROM public.account_statement_handovers h WHERE h.original_account_id=OLD.ledger_account_id OR h.original_customer_id=OLD.customer_id)
   OR EXISTS(SELECT 1 FROM public.account_statement_handover_vouchers x WHERE OLD.voucher_id IN(x.reversal_voucher_id,x.mirror_voucher_id))) THEN
   RAISE EXCEPTION 'Handed-over statement history is preserved; post a new entry to the successor account instead';
 END IF;
 IF TG_OP<>'DELETE' AND (
      EXISTS(SELECT 1 FROM public.account_statement_handovers h WHERE h.original_account_id=NEW.ledger_account_id OR h.original_customer_id=NEW.customer_id)
   OR EXISTS(SELECT 1 FROM public.account_statement_handover_vouchers x WHERE NEW.voucher_id IN(x.reversal_voucher_id,x.mirror_voucher_id))) THEN
   RAISE EXCEPTION 'This account was handed over to another company; post to its successor account';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER account_statement_handover_entry_guard BEFORE INSERT OR UPDATE OR DELETE ON public.voucher_entries
 FOR EACH ROW EXECUTE FUNCTION public.account_statement_handover_entry_guard();

CREATE FUNCTION public.account_statement_handover_voucher_held(vid integer)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT vid IS NOT NULL AND (
   EXISTS(SELECT 1 FROM public.account_statement_handover_vouchers x WHERE vid IN(x.reversal_voucher_id,x.mirror_voucher_id))
   OR EXISTS(SELECT 1 FROM public.voucher_entries e JOIN public.account_statement_handovers h
       ON h.original_account_id=e.ledger_account_id OR h.original_customer_id=e.customer_id
     WHERE e.voucher_id=vid))
$fn$;
CREATE FUNCTION public.account_statement_handover_voucher_guard()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND
     (NEW.company_id,NEW.voucher_type,NEW.voucher_date,NEW.effective_date,NEW.description,NEW.total_amount,NEW.currency,NEW.exchange_rate,NEW.optional,NEW.deleted_at)
     IS DISTINCT FROM
     (OLD.company_id,OLD.voucher_type,OLD.voucher_date,OLD.effective_date,OLD.description,OLD.total_amount,OLD.currency,OLD.exchange_rate,OLD.optional,OLD.deleted_at)) THEN
   IF public.account_statement_handover_voucher_held(OLD.id) THEN
     RAISE EXCEPTION 'Voucher % is part of a reconciled account handover; correct it with a new entry', OLD.voucher_number;
   END IF;
 END IF;
 IF TG_OP<>'DELETE' AND public.account_statement_handover_voucher_held(NEW.reversal_of_voucher_id) THEN
   RAISE EXCEPTION 'A reconciled account handover voucher cannot be reversed in place; post a new correcting entry';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER account_statement_handover_voucher_guard BEFORE INSERT OR UPDATE OR DELETE ON public.vouchers
 FOR EACH ROW EXECUTE FUNCTION public.account_statement_handover_voucher_guard();

CREATE FUNCTION public.account_statement_handover_ledger_guard()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF EXISTS(SELECT 1 FROM public.account_statement_handovers h WHERE h.original_account_id=OLD.id) THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'A handed-over original account keeps its statement'; END IF;
   IF NEW.active OR (NEW.company_id,NEW.code,NEW.account_type,NEW.opening_balance,NEW.opening_balance_side,NEW.deleted_at)
      IS DISTINCT FROM (OLD.company_id,OLD.code,OLD.account_type,OLD.opening_balance,OLD.opening_balance_side,OLD.deleted_at) THEN
     RAISE EXCEPTION 'A handed-over original account stays inactive in its original company';
   END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.account_statement_handovers h WHERE h.successor_account_id=OLD.id) THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'A handover successor account cannot be deleted'; END IF;
   IF (NEW.company_id,NEW.account_type,NEW.opening_balance,NEW.opening_balance_side,NEW.deleted_at)
      IS DISTINCT FROM (OLD.company_id,OLD.account_type,OLD.opening_balance,OLD.opening_balance_side,OLD.deleted_at) THEN
     RAISE EXCEPTION 'A handover successor account keeps its company, type and zero opening';
   END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER account_statement_handover_ledger_guard BEFORE UPDATE OR DELETE ON public.ledger_accounts
 FOR EACH ROW EXECUTE FUNCTION public.account_statement_handover_ledger_guard();

CREATE FUNCTION public.account_statement_handover_customer_guard()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF EXISTS(SELECT 1 FROM public.account_statement_handovers h WHERE OLD.id IN(h.original_customer_id,h.successor_customer_id)) THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'A handed-over customer keeps its statement'; END IF;
   IF (NEW.company_id,NEW.ledger_account_id,NEW.opening_balance,NEW.opening_balance_side)
      IS DISTINCT FROM (OLD.company_id,OLD.ledger_account_id,OLD.opening_balance,OLD.opening_balance_side) THEN
     RAISE EXCEPTION 'A handed-over customer keeps its company, ledger link and opening';
   END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
CREATE TRIGGER account_statement_handover_customer_guard BEFORE UPDATE OR DELETE ON public.customers
 FOR EACH ROW EXECUTE FUNCTION public.account_statement_handover_customer_guard();

-- Version 2 freight handover: the production statement handover above, bound
-- to the converted trades that credited the original parent freight account.
CREATE OR REPLACE FUNCTION public.properties_freight_statement_handover_ok(handover_key integer, trade_key integer, successor_key integer)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE h RECORD; t RECORD; m jsonb; q jsonb; old_owner integer; old_account integer; s RECORD;
BEGIN
 SELECT * INTO h FROM public.intercompany_audit_events WHERE id=handover_key AND event_type='properties-historical-freight-account-handover';
 IF NOT FOUND OR h.payload->>'version' IS DISTINCT FROM '2' THEN RETURN FALSE; END IF;
 SELECT * INTO t FROM public.intercompany_trades WHERE id=trade_key;
 IF NOT FOUND OR h.source_company_id<>t.source_company_id THEN RETURN FALSE; END IF;
 SELECT e.payload->'manifest' INTO m FROM public.intercompany_audit_events e
   WHERE e.event_type='properties-historical-otw-converted' AND e.event_key='properties-historical-otw:v1:'||t.physical_container_id
     AND e.source_company_id=t.source_company_id AND e.source_reference=t.id::text;
 IF NOT FOUND OR m#>>'{originalPo,freightPaidBy}' IS DISTINCT FROM 'parent' THEN RETURN FALSE; END IF;
 old_owner:=CASE WHEN m#>>'{periodicEvidence,mode}'='legacy-subsidiary-periodic' THEN (m#>>'{periodicEvidence,originalParentCompanyId}')::integer
   WHEN m#>>'{periodicEvidence,mode}'='legacy-periodic' THEN (m#>>'{originalPo,companyId}')::integer ELSE NULL END;
 old_account:=(m#>>'{periodicEvidence,freightAccountId}')::integer;
 q:=h.payload;
 SELECT * INTO s FROM public.account_statement_handovers x WHERE x.id=(q->>'statementHandoverId')::integer;
 IF NOT FOUND OR old_owner IS NULL OR old_account IS NULL
   OR h.event_key IS DISTINCT FROM ('properties-freight-handover:v1:'||t.source_company_id||':'||old_account)
   OR h.source_reference IS DISTINCT FROM old_account::text
   OR q->>'originalVoucherOwnershipPreserved' IS DISTINCT FROM 'true'
   OR q->>'formerParentId' IS DISTINCT FROM old_owner::text OR q->>'propertiesId' IS DISTINCT FROM t.source_company_id::text
   OR q->>'originalAccountId' IS DISTINCT FROM old_account::text OR q->>'successorAccountId' IS DISTINCT FROM successor_key::text
   OR NOT COALESCE(q->'tradeIds' @> jsonb_build_array(trade_key),FALSE)
   OR COALESCE(q->>'reviewDigest','') IS DISTINCT FROM s.review_digest
   OR (q->>'effectiveDate')::date IS DISTINCT FROM s.handover_date
   OR s.source_company_id<>old_owner OR s.destination_company_id<>t.source_company_id
   OR s.original_account_id<>old_account OR s.successor_account_id<>successor_key
   OR NOT EXISTS(SELECT 1 FROM public.ledger_accounts a WHERE a.id=successor_key AND a.company_id=t.source_company_id
       AND a.active AND a.deleted_at IS NULL AND a.account_type IN('Liability','Current Liability') AND COALESCE(a.opening_balance,0)=0)
   THEN RETURN FALSE; END IF;
 IF public.erp_company_scope_matches(old_owner) AND NOT EXISTS(SELECT 1 FROM public.ledger_accounts a
     WHERE a.id=old_account AND a.company_id=old_owner AND NOT a.active AND a.deleted_at IS NULL) THEN RETURN FALSE; END IF;
 RETURN TRUE;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range OR invalid_datetime_format THEN RETURN FALSE;
END $function$;

-- Keep the reviewed version 1 rules unchanged; dispatch version 2 above.
ALTER FUNCTION public.properties_freight_handover_ok(integer,integer,integer) RENAME TO properties_freight_handover_v1_ok;
CREATE FUNCTION public.properties_freight_handover_ok(handover_key integer, trade_key integer, successor_key integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
 SELECT CASE WHEN (SELECT e.payload->>'version' FROM public.intercompany_audit_events e WHERE e.id=handover_key)='2'
   THEN public.properties_freight_statement_handover_ok(handover_key,trade_key,successor_key)
   ELSE public.properties_freight_handover_v1_ok(handover_key,trade_key,successor_key) END
$function$;
