-- Ledger-derived read models for the Factory daybook and customer balances
-- (audit item 4.6, docs/engineering/ledger-derived-daybook.md).
--
-- A Factory transaction is written three times: the ledger voucher, rows in
-- factory_daybook_entries and rows in customer_balances. These views derive
-- the daybook rows and the customer balance movements from the ledger, so
-- readers can stop depending on the two copies. Nothing is written or
-- removed: the old writes stay in place until a later step retires them.
--
-- Covered family (first slice): Factory POS sales. Each live sale has one
-- voucher FPOS-RCPT-{sale} (accounting/factoryPosReceipt.ts):
--   - the FACTORY_BALE_SALES_INCOME credit line  -> daybook BALE_SALE
--   - each deduction line (not cash, not customer, not income)
--                                                -> daybook POS_EXPENSE
--   - the customer line (unpaid part of a credit sale)
--                                                -> customer balance movement
-- Other daybook families keep reading their stored rows until they are
-- added here with their own reconciliation.
--
-- All views run with the caller's rights (security_invoker), so the
-- company-scope row security of every table they read applies unchanged.

CREATE OR REPLACE VIEW public.factory_pos_sale_ledger_lines WITH (security_invoker = true) AS
SELECT s.company_id,
       s.id AS sale_id,
       s.sale_number,
       s.customer_name,
       s.customer_id AS sale_customer_id,
       s.payment_type,
       s.created_by AS sale_created_by,
       s.created_at AS sale_created_at,
       v.id AS voucher_id,
       v.voucher_date,
       v.effective_date,
       v.currency AS voucher_currency,
       v.exchange_rate AS voucher_rate,
       v.created_at AS voucher_created_at,
       ve.id AS voucher_entry_id,
       ve.ledger_account_id,
       ve.customer_id,
       ve.narration,
       COALESCE(ve.transaction_debit_amount, ve.debit_amount, 0)
         - COALESCE(ve.transaction_credit_amount, ve.credit_amount, 0) AS native_net,
       COALESCE(ve.debit_amount, 0) - COALESCE(ve.credit_amount, 0) AS base_net,
       CASE
         WHEN la.code = 'FACTORY_BALE_SALES_INCOME' AND ve.customer_id IS NULL THEN 'income'
         WHEN ve.customer_id IS NOT NULL THEN 'customer'
         WHEN ve.ledger_account_id IS NOT DISTINCT FROM s.cash_account_id THEN 'cash'
         ELSE 'deduction'
       END AS line_role
  FROM public.vouchers v
  JOIN public.factory_pos_sales s
    ON v.voucher_number ~ '^FPOS-RCPT-[0-9]+$'
   AND s.id = substring(v.voucher_number FROM '^FPOS-RCPT-([0-9]+)$')::integer
   AND s.company_id = v.company_id
  JOIN public.voucher_entries ve ON ve.voucher_id = v.id
  LEFT JOIN public.ledger_accounts la ON la.id = ve.ledger_account_id
 WHERE v.deleted_at IS NULL
   AND v.source_module = 'FACTORY_POS';

COMMENT ON VIEW public.factory_pos_sale_ledger_lines IS
  'Lines of live FPOS-RCPT vouchers with their role in the sale (income, cash, deduction, customer). docs/engineering/ledger-derived-daybook.md';

-- Daybook rows derived from the ledger, in factory_daybook_entries' shape.
CREATE OR REPLACE VIEW public.factory_ledger_daybook_rows WITH (security_invoker = true) AS
SELECT l.company_id,
       l.voucher_date AS tx_date,
       CASE l.line_role WHEN 'income' THEN 'BALE_SALE' ELSE 'POS_EXPENSE' END::text AS tx_type,
       l.sale_id AS reference_id,
       'factory_pos_sales'::text AS reference_table,
       CASE l.line_role
         WHEN 'income' THEN
           'Factory POS Sale ' || l.sale_number
             || COALESCE(' – ' || NULLIF(l.customer_name, ''), '')
             || CASE WHEN l.payment_type = 'CREDIT' THEN ' [CREDIT]' ELSE '' END
         ELSE
           CASE WHEN l.narration = 'POS deduction – ' || l.sale_number OR NULLIF(l.narration, '') IS NULL
                THEN 'Deduction' ELSE l.narration END
             || ' – POS ' || l.sale_number
             || COALESCE(' (' || NULLIF(l.customer_name, '') || ')', '')
       END AS description,
       COALESCE(l.voucher_currency, 'USD')::varchar(10) AS currency_code,
       round(CASE l.line_role WHEN 'income' THEN -l.native_net ELSE l.native_net END, 2) AS amount_currency,
       COALESCE(NULLIF(l.voucher_rate, 0), 1)::numeric(20,8) AS fx_rate_to_usd,
       round(CASE l.line_role WHEN 'income' THEN -l.base_net ELSE l.base_net END, 2) AS amount_usd,
       NULL::date AS effective_date,
       l.sale_created_at AS created_at,
       l.sale_created_by AS created_by,
       'factory_pos_sale'::text AS family,
       l.voucher_id,
       l.voucher_entry_id
  FROM public.factory_pos_sale_ledger_lines l
 WHERE l.line_role IN ('income', 'deduction');

-- Customer balance movements derived from the ledger, per sale.
CREATE OR REPLACE VIEW public.factory_ledger_customer_movements WITH (security_invoker = true) AS
SELECT l.company_id,
       l.customer_id,
       l.sale_id AS reference_id,
       'factory_pos_sale'::text AS family,
       COALESCE(l.voucher_currency, 'USD')::text AS currency,
       l.voucher_date AS transaction_date,
       round(sum(l.native_net), 2) AS net_amount,
       round(sum(l.base_net), 2) AS net_amount_usd
  FROM public.factory_pos_sale_ledger_lines l
 WHERE l.line_role = 'customer'
 GROUP BY l.company_id, l.customer_id, l.sale_id, l.voucher_currency, l.voucher_date;

-- What the daybook reader shows when it reads the ledger: stored rows of the
-- families not derived yet (and of POS sales with no FPOS-RCPT voucher, such
-- as sales posted before it existed), plus the derived rows. A derived row keeps the id
-- of its stored twin while the old writes still exist (so row links keep
-- working); one without a twin gets an id below -1,000,000,000, which never
-- collides with a stored id or a synthetic voucher row (-voucher id).
CREATE OR REPLACE VIEW public.factory_daybook_entries_ledger WITH (security_invoker = true) AS
SELECT f.id, f.company_id, f.tx_date, f.tx_type, f.reference_id, f.reference_table, f.description,
       f.meta_json, f.currency_code, f.amount_currency, f.fx_rate_to_usd, f.amount_usd,
       f.effective_date, f.created_at, f.created_by
  FROM public.factory_daybook_entries f
 WHERE NOT (f.reference_table = 'factory_pos_sales' AND f.tx_type IN ('BALE_SALE', 'POS_EXPENSE')
            AND EXISTS (SELECT 1 FROM public.factory_pos_sale_ledger_lines l
                         WHERE l.company_id = f.company_id AND l.sale_id = f.reference_id))
UNION ALL
SELECT COALESCE(twin.id, -1000000000 - d.voucher_entry_id) AS id,
       d.company_id, d.tx_date, d.tx_type, d.reference_id, d.reference_table, d.description,
       NULL::text AS meta_json, d.currency_code, d.amount_currency, d.fx_rate_to_usd, d.amount_usd,
       d.effective_date, d.created_at, d.created_by
  FROM public.factory_ledger_daybook_rows d
  LEFT JOIN LATERAL (
    SELECT f.id FROM public.factory_daybook_entries f
     WHERE f.company_id = d.company_id AND f.reference_table = d.reference_table
       AND f.reference_id = d.reference_id AND f.tx_type = d.tx_type
     ORDER BY (f.amount_currency = d.amount_currency) DESC, f.id
     LIMIT 1
  ) twin ON true;

-- Every difference between the stored copies and the ledger for the covered
-- families. Empty means the derived models give exactly what was stored.
-- scripts/reconcile-ledger-derived-daybook.mjs prints it for a database.
CREATE OR REPLACE VIEW public.factory_ledger_derivation_mismatches WITH (security_invoker = true) AS
WITH stored_daybook AS (
  SELECT company_id, reference_id, tx_type, tx_date, currency_code,
         round(amount_currency, 2) AS amount_currency, round(amount_usd, 2) AS amount_usd,
         description, count(*) AS n
    FROM public.factory_daybook_entries
   WHERE reference_table = 'factory_pos_sales' AND tx_type IN ('BALE_SALE', 'POS_EXPENSE')
   GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
), derived_daybook AS (
  SELECT company_id, reference_id, tx_type, tx_date, currency_code,
         amount_currency, amount_usd, description, count(*) AS n
    FROM public.factory_ledger_daybook_rows
   GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
), stored_customer AS (
  SELECT company_id, customer_id, reference_id, currency,
         round(sum(debit_amount - credit_amount), 2) AS net_amount
    FROM public.customer_balances
   WHERE reference_type IN ('FACTORY_POS_SALE', 'FACTORY_POS_DEPOSIT')
   GROUP BY 1, 2, 3, 4
), derived_customer AS (
  SELECT company_id, customer_id, reference_id, currency, sum(net_amount) AS net_amount
    FROM public.factory_ledger_customer_movements
   GROUP BY 1, 2, 3, 4
)
SELECT COALESCE(s.company_id, d.company_id) AS company_id,
       'daybook'::text AS model,
       'factory_pos_sale'::text AS family,
       COALESCE(s.reference_id, d.reference_id) AS reference_id,
       COALESCE(s.tx_type, d.tx_type) AS tx_type,
       NULL::integer AS customer_id,
       COALESCE(s.currency_code, d.currency_code)::text AS currency,
       COALESCE(s.tx_date, d.tx_date) AS tx_date,
       s.amount_currency AS stored_amount,
       d.amount_currency AS derived_amount,
       s.amount_usd AS stored_amount_usd,
       d.amount_usd AS derived_amount_usd,
       COALESCE(s.description, d.description) AS description,
       COALESCE(s.n, 0) AS stored_rows,
       COALESCE(d.n, 0) AS derived_rows
  FROM stored_daybook s
  FULL JOIN derived_daybook d
    ON d.company_id = s.company_id AND d.reference_id = s.reference_id AND d.tx_type = s.tx_type
   AND d.tx_date = s.tx_date AND d.currency_code = s.currency_code
   AND d.amount_currency = s.amount_currency AND d.amount_usd = s.amount_usd
   AND d.description = s.description AND d.n = s.n
 WHERE s.company_id IS NULL OR d.company_id IS NULL
UNION ALL
SELECT COALESCE(s.company_id, d.company_id),
       'customer_balance',
       'factory_pos_sale',
       COALESCE(s.reference_id, d.reference_id),
       NULL,
       COALESCE(s.customer_id, d.customer_id),
       COALESCE(s.currency, d.currency),
       NULL,
       COALESCE(s.net_amount, 0),
       COALESCE(d.net_amount, 0),
       NULL,
       NULL,
       NULL,
       CASE WHEN s.company_id IS NULL THEN 0 ELSE 1 END,
       CASE WHEN d.company_id IS NULL THEN 0 ELSE 1 END
  FROM stored_customer s
  FULL JOIN derived_customer d
    ON d.company_id = s.company_id AND d.customer_id = s.customer_id
   AND d.reference_id = s.reference_id AND d.currency = s.currency
 WHERE COALESCE(s.net_amount, 0) <> COALESCE(d.net_amount, 0);
