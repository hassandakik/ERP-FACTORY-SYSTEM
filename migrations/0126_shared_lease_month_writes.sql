-- A company that rents a unit from another company keeps the lease's monthly rent
-- rows up to date.
--
-- The months of a lease shared with a tenant company are the landlord's rows.
-- The tenant company reads them since 0122, but its own rent run and its rent
-- payments also write them: the run adds the months that have become due and
-- marks a month with the expense voucher it posted, and a payment (or its
-- reversal) adds the months it covers and updates their paid amounts. Under the
-- restricted runtime role (0069) those writes were refused, so the tenant
-- company's hourly rent run stopped before it posted anything.
--
-- The new policies add to the ones of 0068 and 0122 and take nothing away. They
-- read the contracts under the writer's own policy, so only the two companies
-- named on the lease match, and a month added through them carries the lease's
-- own company, module and unit. A tenant company still cannot delete a month.
--
-- PostgreSQL accepts a changed row when any policy does, so a tenant company
-- could have relabelled a landlord's month as its own, which 0068 allows, and
-- then deleted it. The trigger refuses that: only the company that owns a month
-- may move it to another company or lease. No page or job moves one.
--
-- ENABLE'd policies bind the restricted role only, and so does the trigger;
-- today's application login owns this table and is unaffected. No row is read or rewritten. lock_timeout
-- makes a busy table fail this migration instead of queueing requests.
SET LOCAL lock_timeout = '10s';

CREATE POLICY property_monthly_ledger_shared_lease_insert_policy ON public.property_monthly_ledger FOR INSERT
  WITH CHECK ((contract_id, company_id, module, unit_id) IN (
    SELECT c.id, c.company_id, c.module, c.unit_id FROM public.property_contracts c WHERE c.linked_company_id IS NOT NULL));

CREATE POLICY property_monthly_ledger_shared_lease_update_policy ON public.property_monthly_ledger FOR UPDATE
  USING (contract_id IN (SELECT c.id FROM public.property_contracts c WHERE c.linked_company_id IS NOT NULL))
  WITH CHECK ((contract_id, company_id, module, unit_id) IN (
    SELECT c.id, c.company_id, c.module, c.unit_id FROM public.property_contracts c WHERE c.linked_company_id IS NOT NULL));

CREATE FUNCTION public.erp_refuse_shared_lease_month_move() RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  IF row_security_active(TG_RELID) AND NOT public.erp_company_scope_matches(OLD.company_id) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only the company that owns a rent month may move it to another company or lease';
  END IF;
  RETURN NEW;
END
$function$;

CREATE TRIGGER property_monthly_ledger_shared_lease_move_guard
  BEFORE UPDATE OF company_id, contract_id ON public.property_monthly_ledger
  FOR EACH ROW
  WHEN (OLD.company_id IS DISTINCT FROM NEW.company_id OR OLD.contract_id IS DISTINCT FROM NEW.contract_id)
  EXECUTE FUNCTION public.erp_refuse_shared_lease_month_move();
