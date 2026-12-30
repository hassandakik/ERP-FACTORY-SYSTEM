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
begin read only; set local app.company_scope_maintenance='on';select 'RA',v.id,v.voucher_number,regexp_replace(v.description,'\s+',' ','g'),e.ledger_account_id,e.customer_id,e.debit_amount-e.credit_amount from vouchers v join voucher_entries e on e.voucher_id=v.id where v.id in(select voucher_id from voucher_entries where ledger_account_id=4776) and v.deleted_at is null and not v.optional limit 14;
select 'RP',count(*),count(voucher_id) from purchase_orders where company_id=13 and supplier_id=82;
select 'RG',count(*),sum(debit_amount-credit_amount) from voucher_entries e join vouchers v on e.voucher_id=v.id where e.company_id=12 and v.deleted_at is null and not v.optional and (e.ledger_account_id=3847 or e.customer_id=42);
select 'RS',id,company_id,name from stock_groups where id in(137,140);
select 'RF',id,order_date,finalized_at,loading_finalized_at,location_id,status from customer_orders where id=206;
select 'RT',table_name from information_schema.tables where table_schema='public' and table_name like '%centraliz%';rollback;
FIX
exec npm start
