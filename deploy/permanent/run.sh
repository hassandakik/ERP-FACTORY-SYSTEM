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
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RP',case when abs(total_value)<=.10 then 'cents' when total_value<0 then 'negative' when average_rate>0 and round(total_value/nullif(average_rate,0))>=1 and abs(total_value-round(total_value/nullif(average_rate,0))*average_rate)<=round(total_value/nullif(average_rate,0))*.005+.005 then 'rate' else 'other' end,count(*),sum(total_value) from z where loc is null group by 2;
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RN',location_id,code,total_value,average_rate from z where total_value< -1 order by 4 limit 8;
select 'RL',id,name,active,created_at::date,deleted_at::date from locations where company_id=1 order by id limit 15;
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RV',count(distinct z.id),count(distinct z.location_id),min(t.created_at),max(t.created_at) from z join stock_transfer_vouchers t on t.destination_location_id=z.location_id join stock_transfer_items i on i.transfer_id=t.id and i.stock_item_id=z.stock_item_id where z.loc is null;
select 'RA',table_name,action,count(*),min(created_at),max(created_at) from audit_log where company_id=1 and (table_name ilike '%location%' or action ilike '%reset%' or entity_type ilike '%location%' or action ilike '%wipe%') group by 2,3 limit 20;
select 'RH',min(created_at) from audit_log where company_id=1;
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0)select 'RU',count(distinct z.id),sum(z.total_value) from z where loc is null and exists(select from inventory i join locations l on l.id=i.location_id where i.company_id=1 and i.stock_item_id=z.stock_item_id and i.total_value=z.total_value and i.quantity<>0);
rollback;
FIX
exec npm start
