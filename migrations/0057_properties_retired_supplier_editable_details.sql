-- Properties supplier centralization (0039) froze a retired ERP supplier
-- whole: any UPDATE of the original row failed with "Centralized original
-- supplier is historical only", so even correcting its name, e-mail or phone
-- from the supplier edit screen answered with an error.
--
-- The fence now protects what the cutover depends on and nothing else:
--   * the retired supplier still cannot be deleted, and keeps its company,
--     code, active and deletion state, ledger and stock group links, and every
--     opening-balance field exactly as recorded;
--   * its display and contact details (legal name, e-mail, phone, address,
--     tax id, payment terms) may be corrected.
-- The committed history evidence is unaffected: its digests are over the
-- stored audit payload, never the live supplier row.

CREATE OR REPLACE FUNCTION public.properties_guard_supplier_alias_master()
RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF public.properties_retired_supplier(OLD.id) THEN
   IF TG_OP='DELETE' OR
      (NEW.id,NEW.company_id,NEW.code,NEW.active,NEW.deleted_at,NEW.ledger_account_id,NEW.stock_group_id,
       NEW.opening_balance,NEW.opening_balance_side,NEW.opening_balance_native_amount,NEW.opening_balance_currency,
       NEW.opening_balance_historical_rate,NEW.opening_balance_base_amount)
      IS DISTINCT FROM
      (OLD.id,OLD.company_id,OLD.code,OLD.active,OLD.deleted_at,OLD.ledger_account_id,OLD.stock_group_id,
       OLD.opening_balance,OLD.opening_balance_side,OLD.opening_balance_native_amount,OLD.opening_balance_currency,
       OLD.opening_balance_historical_rate,OLD.opening_balance_base_amount) THEN
     RAISE EXCEPTION 'Centralized original supplier is historical only; use Properties identity';
   END IF;
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $guard$;
