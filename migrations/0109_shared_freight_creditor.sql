-- Preserve the selected carrier as the immutable original invoice creditor.
-- NULL retains the previously supported supplier/accrual policy.
ALTER TABLE public.intercompany_shared_charge_invoices
  ADD COLUMN creditor_account_id integer REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION public.ic_guard_shared_freight_creditor()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'pg_catalog', 'public' AS $guard$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.creditor_account_id IS DISTINCT FROM OLD.creditor_account_id THEN
      RAISE EXCEPTION 'Original freight creditor cannot change';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.creditor_account_id IS NOT NULL AND (
    NEW.charge_type <> 'freight' OR NOT EXISTS (
      SELECT 1 FROM public.ledger_accounts l
      WHERE l.id = NEW.creditor_account_id AND l.company_id = NEW.source_company_id
        AND l.active AND l.deleted_at IS NULL
        AND l.account_type IN ('Liability','Current Liability','Accounts Payable')
        AND l.sub_type IS DISTINCT FROM 'Group'
        AND NOT EXISTS (SELECT 1 FROM public.ledger_accounts c WHERE c.parent_id=l.id
          AND c.company_id=l.company_id AND c.deleted_at IS NULL)
    )
  ) THEN RAISE EXCEPTION 'Freight creditor must be a source-company liability account'; END IF;
  RETURN NEW;
END
$guard$;
CREATE TRIGGER ic_shared_freight_creditor_guard BEFORE INSERT OR UPDATE OF creditor_account_id
  ON public.intercompany_shared_charge_invoices FOR EACH ROW EXECUTE FUNCTION public.ic_guard_shared_freight_creditor();
