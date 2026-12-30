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
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RG',loc is null,count(*),count(distinct code),count(distinct location_id),sum(total_value),sum(total_value) filter(where total_value>0),sum(total_value) filter(where total_value<0),count(*) filter(where quantity=0 and abs(total_value)>.1),sum(total_value) filter(where last_updated<'2026-01-01'),count(*) filter(where last_updated<'2026-01-01') from z group by 2;
select 'RC',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name in ('inventory_value_movements','phase3_inventory_valuation_baselines','stock_group_location_archives','stock_group_location_archive_items','audit_logs','stock_transfer_items','voucher_items','container_offloads','stock_adjustments','gl_inventory_cutovers') group by 2;
select 'RA',table_name from information_schema.tables where table_schema='public' and table_name~'audit_log|stock_transfer|opening_stock|reset|deletion';
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RH',count(*),sum(quantity),sum(total_value) from inventory where company_id=1 and location_id in(select location_id from z where loc is null) and quantity<>0;
select 'RF',count(*) from stock_group_location_archives;
select 'RI',count(*) from inventory_value_movements where company_id=1;
rollback;
FIX
exec npm start
