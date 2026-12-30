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
select 'RPO',c.id,c.items_total,c.charges_total,c.grand_total,p.id,p.po_number,p.items_total,p.voucher_id,i.id,i.quantity,i.rate,i.line_total,o.id,o.total_bales,o.additional_cost_per_bale,oi.id,oi.quantity,oi.rate,oi.total_value,oi.value_moved,oi.cogs_variance,s.id,z.quantity,z.average_rate,z.total_value from containers c join purchase_orders p on c.id=p.container_id join po_line_items i on i.po_id=p.id join stock_items s on s.id=i.stock_item_id join container_offloads o on o.container_id=c.id join container_offload_items oi on oi.offload_id=o.id and oi.stock_item_id=s.id join inventory z on z.stock_item_id=s.id and z.location_id=145 where c.company_id=17 and c.container_number='INVJNAH#667' and s.code='HMD12092';
select 'RGL',v.id,v.voucher_number,v.total_amount,v.optional,v.deleted_at,e.ledger_account_id,e.supplier_id,e.debit_amount,e.credit_amount,e.base_debit_amount,e.base_credit_amount,e.transaction_debit_amount,e.transaction_credit_amount,v.description from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=17 and (v.id=18826 or v.description ilike '%JNAH#667%');
select 'RF',d.unit_price,count(*),sum(d.line_total),f.goods_subtotal,f.customer_total from factory_dispatch_trip_financial_bales d join factory_dispatch_trip_financials f on f.id=d.financial_id and d.snapshot_revision=f.snapshot_revision where d.company_id=12 and d.dispatch_id=17 and d.article_code='HMD12092' group by 2,5,6;
select 'RM',m.id,m.quantity_delta,m.unit_cost from canonical_stock_movements m join stock_items s on s.id=m.stock_item_id where m.company_id=17 and m.source_type='container-offload' and m.source_id='636' and s.code='HMD12092';
select 'RB',v.company_id,sum(e.debit_amount-e.credit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.deleted_at is null and not v.optional and ((v.company_id=17 and e.supplier_id=84) or (v.company_id=13 and e.ledger_account_id=4896) or (v.company_id=12 and e.ledger_account_id=845)) group by 2;
select 'RC',count(*),count(reversal_of_voucher_id) from vouchers where company_id=17;
commit;
FIX
exec npm start
