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
# JNAH_CHECK98
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1

db -v ON_ERROR_STOP=0 <<'CHECK98' || echo 'query ended'
SET default_transaction_read_only=on;
SET app.company_scope_maintenance='on';
SET statement_timeout='30s';
select 'JTABLE',string_agg(tablename,',') from pg_tables where schemaname='public' and tablename ~ 'stock|inventory|return|sack|adjustment|voucher_item|sales_item';
select 'JC',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and (table_name in ('stock_movements','stock_adjustments','stock_adjustment_items','voucher_items','inventory','inventory_movements','stock_transfer_items','stock_transfers','sales_items','daybook_entries') or column_name ~ 'bale_ref|sack_ref') group by 2;
select 'JV',voucher_type,count(*),sum(total_amount) from vouchers where company_id=17 and (description ~* 'return|deduct|factory|beirut|back to|رجع|مرتجع|رد |adjust|6930|7300|7280|98 bale|93 bale' or voucher_date between '2026-11-13' and '2026-11-19') and deleted_at is null group by 2;
CHECK98
exec npm start
