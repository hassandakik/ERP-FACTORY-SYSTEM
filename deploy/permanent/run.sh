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
select 'RX',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name in ('customers','containers','purchase_orders','vouchers','customer_orders','factory_dispatch_trip_financials','suppliers','voucher_entries') group by 2;
select 'RH',table_name from information_schema.tables where table_schema='sandbox_jnah_history';
with e as (select e.* from voucher_entries e join vouchers v on v.id=e.voucher_id where v.deleted_at is null and not v.optional and v.company_id=e.company_id) select 'RL',l.id,l.name,count(e.id),sum(debit_amount),sum(credit_amount),sum(debit_amount-credit_amount) from ledger_accounts l left join e on e.ledger_account_id=l.id where l.id in(845,1067,2680,4434,4896,4779) group by 2,3;
with e as (select e.* from voucher_entries e join vouchers v on v.id=e.voucher_id where v.deleted_at is null and not v.optional and v.company_id=e.company_id) select 'RS',s.company_id,s.id,to_jsonb(s)->>'supplier_name',to_jsonb(s)->>'opening_balance',sum(debit_amount-credit_amount) from suppliers s left join e on e.supplier_id=s.id where s.company_id in(13,17) and (s.id in(28,84) or to_jsonb(s)::text~*'beirut|hmd') group by s.id;
select 'RP',company_id,count(*),sum(grand_total) from containers where deleted_at is null group by 2;
rollback;
FIX
exec npm start
