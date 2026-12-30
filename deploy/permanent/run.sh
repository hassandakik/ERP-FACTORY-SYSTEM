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
select 'RP',c.company_id,c.supplier_id,s.legal_name,c.status,count(*),sum(c.items_total),sum(c.grand_total) from containers c join suppliers s on s.id=c.supplier_id where c.deleted_at is null and c.company_id<>13 and (s.legal_name~*'hmd|hassan|beirut|jnah' or exists(select from customer_orders o where o.customer_id=23 and o.deleted_at is null and (o.invoice_number=c.container_number or o.container_number=c.container_number))) group by 2,3,4,5;
with e as (select e.* from voucher_entries e join vouchers v on v.id=e.voucher_id where v.deleted_at is null and not v.optional and v.company_id=e.company_id) select 'RE',ledger_account_id,customer_id,count(*),sum(debit_amount-credit_amount) from e where company_id=12 and (customer_id in(23,41) or ledger_account_id=845) group by 2,3;
select 'RI',o.invoice_number,o.container_number,o.grand_total,o.destination from customer_orders o where customer_id=23 and deleted_at is null and status='FINALIZED' order by id desc limit 6;
select 'RF',f.status,o.status,count(*),sum(customer_total),sum(goods_subtotal) from factory_dispatch_trip_financials f join customer_orders o on o.id=f.order_id where o.customer_id=23 and o.deleted_at is null group by 2,3;
select 'RT',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and (table_name like '%intercompany%container%' or table_name like '%dispatch_trips%' or table_name like '%container_transfer%') group by 2;
select 'RN',id,company_id,legal_name from suppliers where legal_name~*'hmd|hassan trading|beirut';
select 'RJ',c.container_number,c.grand_total from containers c where c.supplier_id=82 and deleted_at is null order by id desc limit 6;
rollback;
FIX
exec npm start
