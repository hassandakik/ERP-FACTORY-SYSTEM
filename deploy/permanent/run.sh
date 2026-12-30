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
with x as (select * from containers where deleted_at is null and supplier_id in(27,82,84)) select 'RR',x.company_id,count(*),sum(l.quantity),sum(l.supplier_credit_usd),sum(l.quantity*i.rate) from x join erp_supplier_return_lines l on l.container_id=x.id join purchase_orders p on p.container_id=x.id and p.company_id=x.company_id join po_line_items i on i.po_id=p.id and i.stock_item_id=l.stock_item_id group by 2;
with x as (select * from containers where deleted_at is null and supplier_id in(27,82,84)) select 'RU',x.company_id,count(*),sum(l.supplier_credit_usd) from x join erp_supplier_return_lines l on l.container_id=x.id group by 2;
with x as (select * from containers where deleted_at is null and supplier_id in(27,82,84)) select 'RI',t.state,count(*),sum(x.grand_total) from x join intercompany_trades t on t.physical_container_id=x.id group by 2;
select 'RJ',v.voucher_number,left(v.description,120),e.debit_amount,e.credit_amount from vouchers v join voucher_entries e on v.id=e.voucher_id where e.supplier_id=82 and v.voucher_type='Journal' and not v.optional and v.deleted_at is null;
select 'RC',supplier_id,status,count(*),sum(grand_total) from containers where deleted_at is not null and supplier_id in(27,82,84) group by 2,3;
rollback;
FIX
exec npm start
