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
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0), a as (select z.id k,sum(quantity_delta) q,sum(quantity_delta*unit_cost) v,count(*) ct,(array_agg(source_type order by occurred_at desc,m.id desc))[1] typ from z join canonical_stock_movements m using(company_id,location_id,stock_item_id) group by z.id), b as (select * from z left join a on k=id) select 'RL',company_id,location_id,loc,count(*),count(code),sum(total_value),sum(total_value) filter(where total_value<0),min(last_updated)::date,max(last_updated)::date,count(k),count(*) filter(where q=0),count(*) filter(where round(v,2)=total_value) from b group by 2,3,4 order by 7 desc;
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0), a as (select z.id k,sum(quantity_delta) q,sum(quantity_delta*unit_cost) v,count(*) ct,(array_agg(source_type order by occurred_at desc,m.id desc))[1] typ from z join canonical_stock_movements m using(company_id,location_id,stock_item_id) group by z.id), b as (select * from z left join a on k=id) select 'RT',stock_item_id,code,location_id,total_value,average_rate,last_updated,q,round(v,2),ct,typ from b order by abs(total_value) desc limit 10;
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0), a as (select z.id k,sum(quantity_delta) q,sum(quantity_delta*unit_cost) v,count(*) ct,(array_agg(source_type order by occurred_at desc,m.id desc))[1] typ from z join canonical_stock_movements m using(company_id,location_id,stock_item_id) group by z.id), b as (select * from z left join a on k=id) select 'RD',last_updated::date,typ,count(*),sum(total_value) from b group by 2,3 order by 4 desc limit 12;
select 'RS',table_name from information_schema.tables where table_schema='public' and table_name~'inventor|location|stock_hold|stock_movement';
select 'RX',id,name from companies where name='Lubumbashi';
rollback;
FIX
exec npm start
