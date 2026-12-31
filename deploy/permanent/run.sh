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
select 'RO',id,customer_id,invoice_number,container_number,grand_total,destination,status,order_date,total_qty_bales,subtotal_bales,freight_amount,other_charges_total from customer_orders where customer_id=45;
select 'RC',company_id,id,legal_name,opening_balance,opening_balance_side,active,deleted_at from customers where id in(45,56) or ledger_account_id=4530;
with a as (select v.company_id,v.id,v.voucher_number,v.voucher_date,v.description,e.narration,e.employee_id,e.customer_id,e.ledger_account_id,e.debit_amount d,e.credit_amount c from vouchers v join voucher_entries e on e.voucher_id=v.id where not v.optional and v.deleted_at is null and (e.employee_id=95 or e.customer_id in (45,56) or e.ledger_account_id in(3191,4530))) select 'RS',company_id,employee_id,customer_id,ledger_account_id,count(*),sum(d),sum(c),sum(d-c) from a group by 2,3,4,5;
with a as (select v.company_id,v.id,v.voucher_number,v.voucher_date,v.description,e.narration,e.employee_id,e.customer_id,e.ledger_account_id,e.debit_amount d,e.credit_amount c from vouchers v join voucher_entries e on e.voucher_id=v.id where not v.optional and v.deleted_at is null and (e.employee_id=95 or e.customer_id in (45,56) or e.ledger_account_id in(3191,4530))) select 'RV',company_id,id,voucher_number,voucher_date,d,c,left(regexp_replace(description,'[[:space:]]+',' ','g'),135),left(narration,52) from a order by (employee_id is null) desc,greatest(d,c) desc limit 42;
rollback;
FIX
exec npm start
