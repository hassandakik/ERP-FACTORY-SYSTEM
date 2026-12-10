-- Properties cutover history (0038) froze every enrolled voucher whole: no
-- header change and no line change, even on lines that never touched the
-- migrated credit/receivable accounts. A day-to-day payment voucher that paid
-- the old credit account alongside shop expenses could then not be corrected.
--
-- The lock now protects what the cutover is about and nothing else:
--   * the voucher keeps its company, number, type, dates, currency, rate,
--     optional flag, deletion state and reversal link, and cannot be deleted;
--   * a line on a migrated account (any enrollment's former child credit or
--     former parent receivable) or on a supplier, Factory supplier or customer
--     stays exactly as recorded (only its narration may change);
--   * other lines (cash, bank, expenses, employees, ...) may be added, changed
--     or removed, as long as no line moves into or out of the voucher.
-- The reversal rules are unchanged.

CREATE FUNCTION public.properties_cutover_protected_line(
  ledger_account integer, supplier integer, factory_supplier integer, customer integer)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
 SELECT supplier IS NOT NULL OR factory_supplier IS NOT NULL OR customer IS NOT NULL
   OR (ledger_account IS NOT NULL AND EXISTS(
     SELECT 1 FROM public.properties_purchasing_enrollments e
      WHERE ledger_account IN(e.former_child_credit_account_id,e.former_parent_receivable_account_id)))
$fn$;

CREATE OR REPLACE FUNCTION public.properties_guard_historical_voucher()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
  IF TG_OP<>'INSERT' AND EXISTS(SELECT 1 FROM public.properties_cutover_voucher_history h WHERE h.voucher_id=OLD.id) THEN
    IF TG_OP='DELETE' OR
       (NEW.id,NEW.company_id,NEW.voucher_number,NEW.voucher_type,NEW.voucher_date,NEW.effective_date,NEW.currency,
        NEW.exchange_rate,NEW.optional,NEW.deleted_at,NEW.reversal_of_voucher_id)
       IS DISTINCT FROM
       (OLD.id,OLD.company_id,OLD.voucher_number,OLD.voucher_type,OLD.voucher_date,OLD.effective_date,OLD.currency,
        OLD.exchange_rate,OLD.optional,OLD.deleted_at,OLD.reversal_of_voucher_id) THEN
      RAISE EXCEPTION 'Historical voucher belongs to its original posting company';
    END IF;
  END IF;
  IF TG_OP<>'DELETE' AND NEW.reversal_of_voucher_id IS NOT NULL AND EXISTS(
    SELECT 1 FROM public.properties_cutover_voucher_history h WHERE h.voucher_id=NEW.reversal_of_voucher_id) THEN
    RAISE EXCEPTION 'Historical voucher reversal requires reviewed original-company correction';
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;

CREATE OR REPLACE FUNCTION public.properties_guard_historical_entry()
RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE
  old_held boolean := TG_OP<>'INSERT' AND EXISTS(
    SELECT 1 FROM public.properties_cutover_voucher_history h WHERE h.voucher_id=OLD.voucher_id);
  new_held boolean := TG_OP<>'DELETE' AND EXISTS(
    SELECT 1 FROM public.properties_cutover_voucher_history h WHERE h.voucher_id=NEW.voucher_id);
BEGIN
  IF NOT old_held AND NOT new_held THEN
    RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP='UPDATE' AND NEW.voucher_id IS DISTINCT FROM OLD.voucher_id THEN
    IF old_held THEN RAISE EXCEPTION 'Historical voucher entries are protected'; END IF;
    RAISE EXCEPTION 'Cannot append or redirect entries into historical vouchers';
  END IF;
  -- A narration-only change leaves every amount and account as recorded.
  IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'narration')=(to_jsonb(OLD)-'narration') THEN
    RETURN NEW;
  END IF;
  IF TG_OP<>'INSERT' AND public.properties_cutover_protected_line(
       OLD.ledger_account_id,OLD.supplier_id,OLD.factory_supplier_id,OLD.customer_id) THEN
    RAISE EXCEPTION 'Historical voucher entries are protected';
  END IF;
  IF TG_OP<>'DELETE' AND public.properties_cutover_protected_line(
       NEW.ledger_account_id,NEW.supplier_id,NEW.factory_supplier_id,NEW.customer_id) THEN
    RAISE EXCEPTION 'Cannot append or redirect entries into historical vouchers';
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
