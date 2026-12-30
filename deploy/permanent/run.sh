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
begin read only; set local app.company_scope_maintenance='on';select 'RV',v.id,v.source_module,v.posted_by_engine,v.total_amount,e.id,e.transaction_currency,e.transaction_debit_amount,e.transaction_credit_amount,e.base_debit_amount,e.base_credit_amount,e.rate_convention from vouchers v join voucher_entries e on v.id=e.voucher_id where v.id in(21472,20696);
select 'RT',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name in('vouchers','voucher_entries') and is_nullable='NO' and column_default is null group by 2;
select 'RF',tgrelid::regclass,tgname from pg_trigger where tgrelid in('vouchers'::regclass,'voucher_entries'::regclass) and not tgisinternal;
select 'RC',id,name,account_type from ledger_accounts where company_id=13 and (id in(4725,4726,4727,4745) or name ilike '%container%');
select 'RS',id,paid_amount,payment_status,commission,invoice_number from container_sales where container_id=779;
select 'RA',v.id,v.voucher_number,v.voucher_type,v.source_module,v.supplier_id,e.ledger_account_id,e.supplier_id from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=13 and v.voucher_type='Purchase' order by v.id desc limit 4;rollback;
FIX
exec npm start
