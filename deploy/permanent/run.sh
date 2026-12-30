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
select 'RT',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and (table_name in ('factory_bales','factory_dispatch_trip_financial_bales','customer_order_bales','container_offloads','container_offload_charges','factory_bale_products','sacks','sack_sales','sales_items','factory_dispatch_trips') or table_name~'(bale_cost|sack_sale|offload_payment|sack_profit|container_expense)') group by 2;
select 'RN',string_agg(table_name,',') from information_schema.tables where table_schema='public' and table_name~'sack|offload|bale.*cost|container.*payment|dispatch_trip';
select 'RO',o.id,c.container_number,o.duties,o.transport_fees,o.total_charges from container_offloads o join containers c on c.id=o.container_id where c.supplier_id in(27,84) order by o.id desc limit 6;
select 'RV',v.company_id,v.voucher_type,left(v.description,65),v.total_amount from vouchers v where v.description~'FFAU5500906|CMAU9572470' and not optional and deleted_at is null limit 18;
rollback;
FIX
exec npm start
