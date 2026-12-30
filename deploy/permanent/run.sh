#!/bin/bash
set -euo pipefail
db(){ psql "$DATABASE_URL" -XqAt -v ON_ERROR_STOP=1 "$@"; }
[[ $(db -c 'select current_database()') == erp_sandbox ]] || exit 1
[[ ${COPY_SOURCE:-disabled} == disabled ]] || exit 1
unset COPY_SOURCE
db -1 <<'SQL'
DO $$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='erp_app') THEN
  CREATE ROLE erp_app NOLOGIN;
  GRANT erp_app TO erp_user;
  GRANT USAGE ON SCHEMA public TO erp_app;
  GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO erp_app;
  REVOKE INSERT,UPDATE,DELETE ON public.schema_migrations FROM erp_app;
  GRANT USAGE,SELECT,UPDATE ON ALL SEQUENCES IN SCHEMA public TO erp_app;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,UPDATE,DELETE ON TABLES TO erp_app;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE,SELECT,UPDATE ON SEQUENCES TO erp_app;
 END IF;
END $$;
SELECT format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC',oid::regprocedure)
FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('factory_edge_operator_decide_conflict','factory_edge_operator_sync_control','product_masters_sync_erp','product_masters_sync_factory','worker_masters_sync_erp','worker_masters_sync_factory')
\gexec
SQL
echo 'Isolated ERP database, users, companies, assignments'
db -c "select current_database(), (select count(*) from public.users), (select count(*) from public.companies), (select count(*) from public.user_company_roles)"
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1
db <<'FIX' || echo 'RFAIL'
begin read only;
set local app.company_scope_maintenance='on';
select 'RS',id,legal_name,opening_balance,opening_balance_side from suppliers where id=82;
select 'RC',id,legal_name,opening_balance,opening_balance_side from customers where id=23;
select 'RO',o.status,count(*),sum(o.grand_total),sum(o.subtotal_bales),sum(o.freight_amount+o.other_charges_total) from customer_orders o where company_id=12 and customer_id=23 and deleted_at is null group by 2;
select 'RT',f.status,o.status,count(*),sum(f.customer_total) from factory_dispatch_trip_financials f join customer_orders o on o.id=f.order_id where o.customer_id=23 and o.deleted_at is null and f.company_id=12 group by 2,3;
select 'RB',v.company_id,case when v.company_id=13 then 'HMD' when v.voucher_number like 'INV-GL-%' then 'goods' when v.voucher_number like 'CHARGE-%' then 'charges' when v.description ilike '%dispatch trip%' then 'trips' else 'other' end,count(*),sum(e.debit_amount),sum(e.credit_amount),sum(e.debit_amount-e.credit_amount) from vouchers v join voucher_entries e on e.voucher_id=v.id where not v.optional and v.deleted_at is null and ((v.company_id=12 and (e.ledger_account_id=845 or (e.customer_id=23 and e.ledger_account_id is null))) or (v.company_id=13 and e.supplier_id=82 and e.ledger_account_id is null and e.bank_account_id is null and e.fixed_asset_id is null)) group by 2,3;
select 'RX',v.voucher_number,e.debit_amount-e.credit_amount,left(v.description,48) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=13 and e.supplier_id=82 and v.total_amount<1 and not v.optional and v.deleted_at is null;
rollback;
FIX
exec npm start
