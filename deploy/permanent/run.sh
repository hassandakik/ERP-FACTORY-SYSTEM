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
begin read only; set local app.company_scope_maintenance='on';select 'RB',e.company_id,sum(e.debit_amount-e.credit_amount) from voucher_entries e join vouchers v on v.id=e.voucher_id where not v.optional and v.deleted_at is null and ((e.company_id=13 and (e.ledger_account_id=4777 or (e.customer_id=58 and e.ledger_account_id is null))) or (e.company_id=12 and (e.ledger_account_id=845 or (e.customer_id=23 and e.ledger_account_id is null)))) group by 2;
select 'RI',b.article_code,min(b.bale_name),count(*),s.stock_group_id from customer_order_bales b left join stock_items s on s.company_id=13 and s.code=b.article_code and s.deleted_at is null where order_id=206 group by 2,5;
select 'RV',v.id,v.voucher_number,v.total_amount,e.id,e.ledger_account_id,e.supplier_id,e.debit_amount-e.credit_amount from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=13 and v.voucher_number='JV-13-2026-000020';
select 'RS',c.status,cs.id,c.id,cs.total_amount,cs.voucher_id,p.voucher_id,p.status from container_sales cs join containers c on c.id=cs.container_id left join purchase_orders p on p.container_id=c.id where c.company_id=13 limit 4;
select 'RL',id,name from ledger_accounts where company_id=13 and (id between 4723 and 4729 or name~*'HMD|[Ss]ales|[Tt]ransit|[Ll]oading [Pp]rofit') limit 20;
select 'RD',table_name,string_agg(column_name||'='||coalesce(column_default,'required'),',') from information_schema.columns where table_schema='public' and table_name in('container_sales','containers','purchase_orders','po_line_items','stock_items','container_charges') and is_nullable='NO' group by 2;
select 'RF',conrelid::regclass,pg_get_constraintdef(oid) from pg_constraint where conrelid in ('container_sales'::regclass,'purchase_orders'::regclass,'containers'::regclass) and contype in('u','c');
select 'RH',table_name from information_schema.tables where table_schema='public' and table_name like '%sale%charge%';rollback;
FIX
exec npm start
