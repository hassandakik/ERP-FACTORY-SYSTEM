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
# J667
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1
db <<'FIX' || echo 'RFAIL'
begin read only;set local app.company_scope_maintenance='on';
select 'RP',c.container_number,c.id,p.id,p.voucher_id,c.items_total,c.charges_total,c.grand_total,c.total_kg,o.id,o.total_bales,o.total_charges,o.additional_cost_per_bale,v.total_amount,v.description from containers c join purchase_orders p on p.container_id=c.id join container_offloads o on o.container_id=c.id join vouchers v on v.id=p.voucher_id where c.company_id=17 and c.container_number in('INVJANH#2','INVJNAH#667','INV#77897');
select 'RI',c.container_number,s.code,i.id,i.quantity,i.rate,oi.id,oi.rate,oi.total_value,oi.value_moved,m.id,z.quantity,z.total_value from containers c join purchase_orders p on p.container_id=c.id join po_line_items i on i.po_id=p.id join stock_items s on s.id=i.stock_item_id join container_offloads o on o.container_id=c.id join container_offload_items oi on oi.offload_id=o.id and oi.stock_item_id=s.id left join canonical_stock_movements m on m.stock_item_id=s.id and m.source_type='container-offload' and m.source_id=o.id::text and m.company_id=17 join inventory z on z.stock_item_id=s.id and z.location_id=145 where c.company_id=17 and ((c.container_number in ('INVJANH#2','INVJNAH#667') and s.code='HMD12587') or (c.container_number='INV#77897' and s.code in('HMD11123','HMD11291','HMD12003')) or (c.container_number in('INV1','INVOICE-2','INV-04','ZAATARINV1') and s.code in('HMD11003','HMD11102','HMD11106','HMD11115')));
select 'RR',l.id,l.article_code,l.container_id,l.quantity,l.source_purchase_rate,l.supplier_credit_usd,l.inventory_reduction_usd,l.voucher_id,v.total_amount from erp_supplier_return_lines l join vouchers v on v.id=l.voucher_id where l.company_id=17 and l.article_code in('HMD11003','HMD11102','HMD11106','HMD11115');
select 'RD',t.relname,tgname from pg_trigger g join pg_class t on g.tgrelid=t.oid where not tgisinternal and t.relname in('po_line_items','erp_supplier_return_lines','container_offload_items','canonical_stock_movements','container_offloads');
select 'RX',c.container_number,cc.id,cc.amount,o.duties,o.office_charges,o.transfer_charges,o.transport_fees from containers c join container_offloads o on o.container_id=c.id left join container_charges cc on cc.container_id=c.id where c.company_id=17 and c.container_number in('INVJANH#2','INVJNAH#667','INV#77897');
commit;
FIX
exec npm start
