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
begin read only; set local app.company_scope_maintenance='on';select 'RL',id,company_id,name,account_type,opening_balance,opening_balance_side from ledger_accounts where name ilike '%angola%';
select 'RC',id,company_id,ledger_account_id,legal_name,code,opening_balance,opening_balance_side,active,deleted_at from customers where legal_name ilike '%angola%' or ledger_account_id in(select id from ledger_accounts where name ilike '%angola%');
select 'RO',id,customer_id,order_date,invoice_number,container_number,subtotal_bales,freight_amount,other_charges_total,grand_total,total_qty_bales from customer_orders where id=206;
select 'RV',v.company_id,v.id,v.voucher_number,v.voucher_date,v.voucher_type,v.optional,v.deleted_at is null,left(v.description,95),string_agg(concat(e.ledger_account_id,'/',e.customer_id,'/',e.supplier_id,'=',e.debit_amount-e.credit_amount),',') from vouchers v join voucher_entries e on v.id=e.voucher_id where v.company_id in(12,13) and (v.description~*'angola|5989692|011995' or v.total_amount=21286 or v.id in(select voucher_id from voucher_entries where ledger_account_id in(select id from ledger_accounts where name ilike '%angola%'))) group by v.id order by v.id desc limit 40;
select 'RS',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name in ('sales','sales_items','customer_order_charges','containers','purchase_orders','po_line_items') group by 2;
select 'RT',table_name from information_schema.tables where table_schema='public' and table_name~'order_charge|sales_invoice|export_sale|customer_invoice';rollback;
FIX
exec npm start
