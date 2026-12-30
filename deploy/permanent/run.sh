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
# J667
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1
db <<'FIX' || echo 'RFAIL'
begin isolation level repeatable read;
set local app.company_scope_maintenance='on';
set local lock_timeout='4s';
create temp view zitems as select s.code,i.* from inventory i join stock_items s on i.stock_item_id=s.id where i.company_id=17 and i.location_id=145 and s.code in ('HMD12013','HMD11089');
select 'RZ',* from zitems;
select 'RGL',sum(total_value) from inventory where company_id=17;
select 'RLED',sum(debit_amount-credit_amount) from voucher_entries e join vouchers v on v.id=e.voucher_id where v.company_id=17 and not v.optional and v.deleted_at is null and ledger_account_id=3288;
select 'RO',z.code,i.id,i.offload_id,i.quantity,i.rate,i.total_value,i.value_moved,i.cogs_variance from zitems z join container_offload_items i on i.stock_item_id=z.stock_item_id;
select 'RM',z.code,m.id,m.source_type,m.source_id,m.quantity_delta,m.unit_cost,m.occurred_at,sum(m.quantity_delta) over(partition by z.code order by m.occurred_at,m.id) from zitems z join canonical_stock_movements m on m.stock_item_id=z.stock_item_id and m.location_id=145 and m.company_id=17 order by z.code,m.occurred_at,m.id;
rollback;
FIX
exec npm start
