-- One exchange-rate store for readers (audit item 4.5).
--
-- Two tables hold saved rates with opposite conventions:
--   exchange_rates    ERP, Rentals: a quoted pair; USD -> X means X units per
--                     1 USD (amount / rate), X -> USD means USD per 1 X
--                     (amount * rate). numeric(20,6).
--   factory_fx_rates  Factory: USD per 1 unit of currency_code (amount * rate),
--                     with a source (manual, auto, archived). numeric(20,8).
--
-- fx_rate_quotes is the one read store over both. Each row carries the stored
-- value unchanged and an explicit direction, so a reader never has to know
-- which table or convention a rate came from:
--   direction = 'UNITS_PER_USD'  stored_rate is currency units per 1 USD
--   direction = 'USD_PER_UNIT'   stored_rate is USD per 1 currency unit
-- `currency` is the normalised code (XOF is the project's CFA);
-- `quoted_currency` is the code exactly as quoted (upper case), for the
-- readers whose rule is the exact stored pair.
--
-- No data moves: rates are facts and keep their stored value and precision.
-- The writers still write the two tables; the view reads them live. It runs
-- with the caller's rights (security_invoker), so the company-scope row
-- security of both tables applies to it unchanged.
CREATE VIEW public.fx_rate_quotes WITH (security_invoker = true) AS
SELECT 'company'::text AS store,
       er.id AS rate_id,
       er.company_id,
       CASE
         WHEN upper(er.from_currency) = 'USD'
           THEN CASE WHEN upper(er.to_currency) = 'XOF' THEN 'CFA' ELSE upper(er.to_currency) END
         ELSE CASE WHEN upper(er.from_currency) = 'XOF' THEN 'CFA' ELSE upper(er.from_currency) END
       END::text AS currency,
       CASE WHEN upper(er.from_currency) = 'USD' THEN upper(er.to_currency) ELSE upper(er.from_currency) END::text
         AS quoted_currency,
       CASE WHEN upper(er.from_currency) = 'USD' THEN 'UNITS_PER_USD' ELSE 'USD_PER_UNIT' END::text AS direction,
       er.rate::numeric AS stored_rate,
       er.effective_date,
       'company'::text AS source,
       er.created_at
  FROM public.exchange_rates er
 WHERE upper(er.from_currency) = 'USD' OR upper(er.to_currency) = 'USD'
UNION ALL
SELECT 'factory'::text AS store,
       fx.id AS rate_id,
       fx.company_id,
       upper(fx.currency_code)::text AS currency,
       upper(fx.currency_code)::text AS quoted_currency,
       'USD_PER_UNIT'::text AS direction,
       fx.rate_to_usd::numeric AS stored_rate,
       fx.effective_date,
       fx.source::text AS source,
       fx.created_at
  FROM public.factory_fx_rates fx;

COMMENT ON VIEW public.fx_rate_quotes IS
  'One read store for saved exchange rates (audit 4.5). direction says how stored_rate converts: UNITS_PER_USD -> usd = amount / stored_rate; USD_PER_UNIT -> usd = amount * stored_rate. Read through server/services/fx/exchangeRateService.ts.';

DO $grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app') THEN
    GRANT SELECT ON public.fx_rate_quotes TO erp_app;
  END IF;
END
$grant$;
