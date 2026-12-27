-- A company sees the few rows of another company that its own records name: the
-- container it bought through a linked trade, the supplier on its order, the shop
-- in its bonus rates, and the unit, months and payments of a lease shared with it.
--
-- A linked container stays the selling company's row: the buyer has its own
-- order and receipt, and its container list, tracking and receipt pages read
-- the seller's row through the trade. Under the restricted runtime role (0069)
-- the policy of 0068 showed that row to the seller only, so those pages came up
-- empty. property_contracts already matches on linked_company_id (0068), but the
-- unit, monthly ledger and payments below a shared contract did not follow it.
--
-- The new policies add to the ones of 0068 (PostgreSQL allows a row when any
-- policy does) and take nothing away. Each reads the trades or the contracts
-- once per query, under the reader's own policies, so a company named by
-- neither side of a trade or lease still sees nothing:
--   - containers: the buyer reads the row and may save tracking on it, while the
--     trade is active. It cannot insert or delete one;
--   - suppliers: read only, for the supplier named on the company's own order,
--     proforma or container. Orders older than the Properties purchasing setup
--     name a supplier of a sister company;
--   - locations: read only, for the location named by the company's own bonus
--     rates (one company pays a bonus on sales in another's shop);
--   - property_units, property_monthly_ledger, property_payments: read only.
--
-- The rows below a container (charges, offloads, documents) follow the container
-- they belong to (0119), so a linked buyer reaches those as well. What the buyer
-- is shown and may change of them stays decided by the pages, as it is today.
--
-- ENABLE'd policies bind the restricted role only; today's application login
-- owns these tables and is unaffected. No row is read or rewritten. Each
-- statement needs a brief table lock; lock_timeout makes a busy table fail this
-- migration (rolled back as a whole) instead of queueing requests.
SET LOCAL lock_timeout = '10s';

CREATE POLICY containers_linked_buyer_read_policy ON public.containers FOR SELECT
  USING (id IN (SELECT t.physical_container_id FROM public.intercompany_trades t WHERE t.state = 'active'));

CREATE POLICY containers_linked_buyer_update_policy ON public.containers FOR UPDATE
  USING (id IN (SELECT t.physical_container_id FROM public.intercompany_trades t WHERE t.state = 'active'))
  WITH CHECK (id IN (SELECT t.physical_container_id FROM public.intercompany_trades t WHERE t.state = 'active'));

CREATE POLICY suppliers_named_on_order_read_policy ON public.suppliers FOR SELECT
  USING (id IN (SELECT o.supplier_id FROM public.purchase_orders o)
    OR id IN (SELECT p.supplier_id FROM public.supplier_proformas p)
    OR id IN (SELECT c.supplier_id FROM public.containers c));

CREATE POLICY locations_bonus_rate_read_policy ON public.locations FOR SELECT
  USING (id IN (SELECT r.location_id FROM public.employee_bale_pct_rates r)
    OR id IN (SELECT r.location_id FROM public.employee_bale_rates r)
    OR id IN (SELECT e.sales_bonus_pct_location_id FROM public.employees e WHERE e.sales_bonus_pct_location_id IS NOT NULL));

CREATE POLICY property_units_shared_lease_read_policy ON public.property_units FOR SELECT
  USING (id IN (SELECT c.unit_id FROM public.property_contracts c WHERE c.linked_company_id IS NOT NULL));

CREATE POLICY property_monthly_ledger_shared_lease_read_policy ON public.property_monthly_ledger FOR SELECT
  USING (contract_id IN (SELECT c.id FROM public.property_contracts c WHERE c.linked_company_id IS NOT NULL));

CREATE POLICY property_payments_shared_lease_read_policy ON public.property_payments FOR SELECT
  USING (contract_id IN (SELECT c.id FROM public.property_contracts c WHERE c.linked_company_id IS NOT NULL));
