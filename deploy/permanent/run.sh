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
select 'JB1',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name in ('intercompany_trades','intercompany_trade_source_pos','factory_dispatch_trip_financials','factory_dispatch_trip_postings','factory_loading_dispatches','purchase_order_items','factory_invoice_document_snapshots','supplier_containers') group by 2;
select 'JB2',v.voucher_type,v.source_module,count(distinct v.id),sum(e.debit_amount),sum(e.credit_amount),count(*) filter(where v.description ~* 'jnah|INV-01193[16]|INV-01194[23]|INV-01196[57]|INV-011978|INV-012007') from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=13 and e.supplier_id=82 and v.deleted_at is null and not v.optional group by 2,3;
select 'JB3',v.voucher_type,v.source_module,count(*),sum(e.debit_amount),sum(e.credit_amount) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=13 and e.ledger_account_id=4896 and v.deleted_at is null and not v.optional group by 2,3;
select 'JB4',id,opening_balance,opening_balance_side from ledger_accounts where id in(845,2680,4896,1067,4434);
select 'JB5',count(*),count(distinct container_number),sum(items_total),sum(grand_total) from containers where company_id=13 and supplier_id=82 and deleted_at is null and container_number ~* 'jnah|INV-01193[16]|INV-01194[23]|INV-01196[57]|INV-011978|INV-012007';
select 'JB6',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and column_name in('customer_id','supplier_id') and (table_name ~ 'factory|order|voucher|offload|container|invoice|customer|purchase') group by 2;
select 'JB7',count(*),count(distinct voucher_id),count(*) filter(where supplier_id=28) from vouchers v join (select distinct voucher_id from voucher_entries where supplier_id=28 and company_id=17) e on e.voucher_id=v.id where v.company_id=17 and v.deleted_at is null and not v.optional;
select 'JB8',v.voucher_type,count(*) from vouchers v where v.company_id=13 and v.deleted_at is null and not v.optional and v.description ~* 'jnah' group by 2;
select 'JB9',count(*),sum(items_total) from purchase_orders where company_id=17 and supplier_id=28;
ROLLBACK;
AUDIT
exec npm start
