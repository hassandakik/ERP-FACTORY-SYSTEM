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
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0) select 'RR',l.id is null,l.company_id,l.deleted_at is null,count(distinct i.location_id),sum(i.total_value),count(*) from inventory i left join locations l on l.id=i.location_id where i.company_id=1 and i.location_id not in(select location_id from z where loc is null) group by 2,3,4;
select 'RS',sum(i.total_value) filter(where i.quantity>0 and i.total_value>0),sum(i.total_value) filter(where i.quantity<0 and i.total_value<0) from locations l join inventory i on i.location_id=l.id where l.company_id=1 and l.deleted_at is null and not exists(select from stock_items si join factory_bale_products p on p.company_id=1 and si.code in(p.code,p.article_code) where si.id=i.stock_item_id and si.company_id=1 and upper(si.uom)='BALE');
select 'RW',sum(i.quantity),sum(i.total_value) filter(where i.quantity=0) from inventory i join locations l on l.id=i.location_id join stock_items s on s.id=i.stock_item_id where i.company_id=1 and l.company_id=1 and s.company_id=1 and l.deleted_at is null and s.deleted_at is null;
select 'RB',id,to_jsonb(a)->>'opening_balance',to_jsonb(a)->>'opening_balance_type' from ledger_accounts a where id in(3711,5015);
rollback;
FIX
exec npm start
