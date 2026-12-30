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
with j as (select c.container_number n,s.code,sum(i.quantity) q,sum(i.line_total) g from containers c join purchase_orders p on p.container_id=c.id and p.supplier_id=c.supplier_id join po_line_items i on i.po_id=p.id join stock_items s on s.id=i.stock_item_id where c.container_number in ('CMAU9572470','CAAU5379196','FFAU5500906') and c.deleted_at is null group by 1,2), f as (select o.container_number n,b.article_code code,count(*) q,sum(price_used) g from customer_orders o join customer_order_bales b on b.order_id=o.id where o.id in(65,185,74) group by 1,2) select 'RB',n,code,j.q,j.g,f.q,f.g from j full join f using(n,code) where j.g is distinct from f.g order by abs(coalesce(j.g,0)-coalesce(f.g,0)) desc limit 18;
select 'RA',v.voucher_number,left(replace(v.description,chr(10),' '),140),e.ledger_account_id,e.supplier_id,e.debit_amount-e.credit_amount from vouchers v join voucher_entries e on e.voucher_id=v.id where v.voucher_number in('JV-1-2026-000097','JV-13-2026-000169') and v.deleted_at is null;
select 'RT',c.container_number,c.grand_total from containers c where c.container_number='CAAU5989692';
rollback;
FIX
exec npm start
