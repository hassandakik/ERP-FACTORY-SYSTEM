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
begin isolation level repeatable read;
set local app.company_scope_maintenance='on';
set local lock_timeout='4s';
select 'RV',count(*),count(reversal_of_voucher_id) from vouchers where company_id=17;
select to_regclass('sandbox_jnah_history.zero35_before') is null as pending \gset
\if :pending
lock table inventory in share row exclusive mode;
create table sandbox_jnah_history.zero35_before as select i.* from inventory i where company_id=17 and location_id=145 and quantity=0 and total_value=.35;
select 'RITEM',s.code,s.name,z.* from sandbox_jnah_history.zero35_before z join stock_items s on s.id=z.stock_item_id;
select 'RM',source_type,source_id,quantity_delta,unit_cost,occurred_at from canonical_stock_movements where company_id=17 and location_id=145 and stock_item_id in(select stock_item_id from sandbox_jnah_history.zero35_before) order by occurred_at desc,id desc limit 20;
do $$
begin
if (select count(*) from sandbox_jnah_history.zero35_before)<>1 then raise exception 'unexpected'; end if;
update inventory set total_value=0,average_rate=0,last_updated=now() where company_id=17 and location_id=145 and quantity=0 and total_value=.35;
end $$;
\endif
commit;
begin read only;
set local app.company_scope_maintenance='on';
select 'RPOST',i.quantity,i.total_value,i.average_rate from inventory i join sandbox_jnah_history.zero35_before z using(id);
select 'RV',count(*),count(reversal_of_voucher_id) from vouchers where company_id=17;
select 'RALL',count(distinct company_id),count(distinct location_id),count(*) filter(where quantity=0 and total_value<>0),count(*) filter(where company_id=17 and quantity=0 and total_value<>0) from inventory;
select 'RCO',c.name,count(*),sum(total_value),count(*) filter(where total_value<0) from inventory i join companies c on c.id=i.company_id where quantity=0 and total_value<>0 group by c.name order by 2 desc;
commit;
FIX
exec npm start
