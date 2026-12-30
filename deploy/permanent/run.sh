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
# REF304352
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1
db <<'FIX' || echo 'REF halted'
BEGIN ISOLATION LEVEL REPEATABLE READ;
set local app.company_scope_maintenance='on';
set local lock_timeout='3s';
select 'RF',i.stock_item_id,i.quantity,i.rate,i.total_value,i.value_moved,i.cogs_variance,p.rate,s.quantity,s.total_value,s.average_rate from container_offload_items i join po_line_items p on p.po_id=722 and p.stock_item_id=i.stock_item_id join inventory s on s.stock_item_id=i.stock_item_id and s.location_id=145 where i.offload_id=599;
select 'RT',source_type,count(*) from canonical_stock_movements where company_id=17 and stock_item_id in(select stock_item_id from container_offload_items where offload_id=599) and id>=(select min(id) from canonical_stock_movements where company_id=17 and source_type='container-offload' and source_id='599') group by 2;
select 'RV',v.id,v.currency,e.debit_amount,e.credit_amount,e.base_debit_amount,e.base_credit_amount,e.transaction_debit_amount,e.transaction_credit_amount from vouchers v join voucher_entries e on e.voucher_id=v.id where v.id in(17269,18826);
select 'RC',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name in('sales_items','canonical_stock_movements','container_offload_items') group by 2;
select 'RP',proname from pg_proc where proname~'replay|revalue|recalc.*stock|weighted_average';
ROLLBACK;
FIX
exec npm start
