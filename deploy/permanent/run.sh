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
select 'RE',company_id,id,first_name,last_name,opening_balance,opening_balance_side,current_balance,active,deleted_at from employees where concat(first_name,' ',last_name)~*'abd|\mdoc|\mdok';
select 'RF',company_id,id,full_name from factory_workers where full_name~*'abd|\mdoc|\mdok';
select 'RC',company_id,id,legal_name,ledger_account_id from customers where legal_name~*'abd|\mdoc|\mdok';
select 'RL',company_id,id,name,opening_balance,opening_balance_side from ledger_accounts where name~*'abd|\mdoc\M|\mdok\M' limit 30;
select 'RV',company_id,id,voucher_number,voucher_date,total_amount,left(description,150) from vouchers where deleted_at is null and not optional and description~*'abd|\mdoc\M' and total_amount>=3000 order by total_amount desc limit 18;
select 'RO',id,customer_id,invoice_number,container_number,grand_total,destination from customer_orders where company_id=12 and (concat(container_number,destination,invoice_number)~*'abd|doc' or customer_id<>23 and status='FINALIZED') order by id desc limit 18;
rollback;
FIX
exec npm start
