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
with z as (select i.*,s.code,l.name loc from inventory i left join stock_items s on s.id=i.stock_item_id left join locations l on l.id=i.location_id where i.company_id in(select id from companies where name='Lubumbashi') and i.quantity=0 and i.total_value<>0), r as (select i.*,case when l.id is not null then 'current' when i.location_id in(select location_id from z) then '25' else 'other' end grp from inventory i left join locations l on l.id=i.location_id and l.company_id=1 and l.deleted_at is null where i.company_id=1) select 'RG',grp,count(*),sum(total_value),sum(total_value) filter(where quantity>0 and total_value>0),sum(total_value) filter(where quantity<0 and total_value<0),sum(total_value) filter(where quantity=0),sum(quantity),sum(quantity) filter(where quantity>0) from r group by 2;
select 'RL',l.name,sum(i.total_value) filter(where i.quantity>0 and i.total_value>0),sum(i.total_value) filter(where i.quantity<0 and i.total_value<0) from locations l left join inventory i on i.location_id=l.id where l.company_id=1 group by 2;
select 'RC',count(*) from gl_inventory_cutovers where company_id=1;
select 'RV',a.id,a.name,a.account_type,sum(e.debit_amount-e.credit_amount) from ledger_accounts a left join voucher_entries e on e.ledger_account_id=a.id join vouchers v on v.id=e.voucher_id where a.company_id=1 and not v.optional and v.deleted_at is null and a.name~*'inventory|stock in hand|closing stock|opening stock' group by 2,3,4 limit 20;
rollback;
FIX
exec npm start
