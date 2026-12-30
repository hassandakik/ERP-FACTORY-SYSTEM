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
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RB',loc is null,count(b.id),sum(b.total_value),count(*) filter(where b.quantity=0 and b.total_value=z.total_value),min(b.created_at) from z left join phase3_inventory_valuation_baselines b using(company_id,location_id,stock_item_id) group by 2;
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RM',loc is null,source_type,count(*),sum(quantity_delta),sum(value_delta) from z join inventory_value_movements using(company_id,location_id,stock_item_id) group by 2,3;
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RA',a.location_id,a.location_name,a.archived_at,a.total_value from stock_group_location_archives a where a.company_id=1;
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RO',count(*),count(distinct o.location_id),sum(i.total_value),count(*) filter(where i.total_value=z.total_value) from z join container_offloads o using(location_id) join container_offload_items i on i.offload_id=o.id and i.stock_item_id=z.stock_item_id where loc is null;
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RT',count(*),count(distinct z.location_id),sum(i.total_amount),count(*) filter(where i.total_amount=z.total_value) from z join stock_transfer_items i on i.source_location_id=z.location_id and i.stock_item_id=z.stock_item_id where loc is null;
select 'RC',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name in ('audit_log','stock_transfer_vouchers','locations','deleted_items') group by 2;
select 'RX',effective_from,status from gl_inventory_cutovers where company_id=1;
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RD',z.location_id,count(*),sum(z.total_value),count(*) filter(where z.total_value>0 and z.average_rate>0 and abs(z.total_value-round(z.total_value/nullif(z.average_rate,0))*z.average_rate)<0.5) from z where loc is null group by 2 order by 2;
rollback;
FIX
exec npm start
