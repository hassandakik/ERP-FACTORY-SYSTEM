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
select 'RC',c.id,c.company_id,c.container_number,c.status,c.grand_total,c.deleted_at,s.legal_name,p.po_number,p.items_total from containers c left join suppliers s on s.id=c.supplier_id left join purchase_orders p on p.container_id=c.id where c.container_number ilike '%5202280%' or c.id in(744,756,757,758) or c.container_number like '%012014%';
select 'RV',v.company_id,v.voucher_number,left(v.description,95),v.total_amount,v.optional,v.deleted_at is null from vouchers v where v.description~*'5202280|012014|012008|INV8876527|INV8875527|INV8876\y' order by v.id desc limit 32;
select 'RO',id,container_notes,booking_info,destination,subtotal_bales,other_charges_total from customer_orders where id in(265,262,227,277);
select 'RB',order_id,article_code,count(*),sum(price_used) from customer_order_bales where order_id in(265,262) group by 2,3 limit 12;
select 'RI',p.container_id,s.code,sum(i.quantity),sum(i.line_total) from purchase_orders p join po_line_items i on i.po_id=p.id join stock_items s on s.id=i.stock_item_id where p.container_id in(756,757,758) and p.supplier_id=82 group by 2,3 limit 15;
rollback;
FIX
exec npm start
