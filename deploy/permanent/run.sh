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
begin read only; set local app.company_scope_maintenance='on';select 'RB',e.company_id,e.ledger_account_id,e.supplier_id,sum(e.debit_amount-e.credit_amount) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.deleted_at is null and not v.optional and (e.ledger_account_id in(4777,3847,845,4745,4776) or e.supplier_id=82) group by 2,3,4;
select 'RN',company_id,count(*),count(reversal_of_voucher_id) from vouchers where company_id in(12,13) group by 2;select 'RV',v.company_id,v.id,v.voucher_number,v.voucher_date,v.total_amount,regexp_replace(v.description,'\s+',' ','g'),e.id,e.ledger_account_id,e.customer_id,e.supplier_id,e.debit_amount-e.credit_amount,regexp_replace(e.narration,'\s+',' ','g') from vouchers v join voucher_entries e on e.voucher_id=v.id where (v.id in(21472,18483) or v.description~*'5989692|011995' or v.voucher_number like 'CHARGE-INV-011995%') and v.deleted_at is null and not v.optional limit 35;
select 'RG',* from customer_order_charges where order_id=206;
select 'RI',count(*),count(distinct b.article_code),sum(b.price_used),count(s.id) from customer_order_bales b left join stock_items s on s.company_id=13 and s.code=b.article_code and s.deleted_at is null where order_id=206;
select 'RS',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name in ('container_charges','stock_items','customer_order_bales','container_sales','container_sale_items') group by 2;
select 'RT',table_name from information_schema.tables where table_schema='public' and table_name~'container.*sale|sale.*container|container.*sold|order.*snapshot';
select 'RL',id,name from ledger_accounts where company_id=13 and name~*'freight|document|clearance|loading profit|commission|sales of|purchases|cost of goods|4745' limit 20;rollback;
FIX
exec npm start
