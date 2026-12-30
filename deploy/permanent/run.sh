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
select 'R'||tag||floor((rn-1)/10),json_agg(data order by rn) from (
select 'C' tag,row_number() over() rn,row_to_json(t) data from (select id,company_id,container_number,items_total,grand_total from containers where supplier_id in(27,82,84) and deleted_at is null) t union all select 'O' tag,row_number() over() rn,row_to_json(t) data from (select id,invoice_number,container_number,grand_total,destination,status from customer_orders where customer_id=23 and deleted_at is null) t union all select 'V' tag,row_number() over() rn,row_to_json(t) data from (select v.id,v.voucher_number,e.debit_amount-e.credit_amount a,left(v.description,95) d,left(e.narration,75) n from vouchers v join voucher_entries e on e.voucher_id=v.id where e.ledger_account_id=845 and v.company_id=12 and not v.optional and v.deleted_at is null) t union all select 'T' tag,row_number() over() rn,row_to_json(t) data from (select dispatch_id,order_id,status,customer_total from factory_dispatch_trip_financials where company_id=12) t
) x group by 1 order by 1;
rollback;
FIX
exec npm start
