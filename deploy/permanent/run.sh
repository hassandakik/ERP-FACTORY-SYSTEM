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
# sandbox audit
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1
db <<'AUDIT' || echo "audit halted"
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL app.company_scope_maintenance='on';
select 'JE1',tgname,replace(left(pg_get_functiondef(tgfoid),1900),chr(10),' ') from pg_trigger where tgname in ('factory_dispatch_final_order_source_guard','factory_dispatch_source_voucher_entries_guard','factory_dispatch_final_voucher_entries_guard');
select 'JE2',relname,tgname from pg_trigger join pg_class on tgrelid=pg_class.oid where not tgisinternal and relname in ('factory_invoice_document_snapshots','customer_balances','factory_invoice_loading_sessions','customer_dispatch_batches');
select 'JE3',id,voucher_number,source_module,voucher_type,optional,is_hidden from vouchers where id in(23188,23189);
select 'JE4',v.id,v.voucher_number,left(v.description,95),e.debit_amount,e.credit_amount from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=12 and v.deleted_at is null and not v.optional and e.ledger_account_id=2680 and e.customer_id is null;
select 'JE5',count(*),sum(case when balance<>0 then 1 else 0 end),max(balance),min(balance),count(distinct reference_id) from customer_balances where company_id=12 and customer_id=41;
select 'JE6',count(*),sum(items_total),sum(grand_total) from ic_effective_containers where company_id=17 and supplier_id=28 and deleted_at is null;
select 'JE7',count(*),count(distinct reference_id) from customer_balances where company_id=12 and customer_id=41 and reference_id in(select id from customer_orders where customer_id=41 and company_id=12);
select 'JE8',count(*),sum(e.credit_amount-e.debit_amount) from voucher_entries e join vouchers v on v.id=e.voucher_id where v.company_id=17 and v.deleted_at is null and not v.optional and e.supplier_id=28 and v.id<>23189;
select 'JE9',count(*) from customer_orders where company_id=12 and customer_id=41 and dispatch_batch_id is not null;
ROLLBACK;
AUDIT
exec npm start
