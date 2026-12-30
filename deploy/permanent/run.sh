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
begin;set local app.company_scope_maintenance='on';
create temp table cmap(n text primary key,num int);insert into cmap values ('INV1',143),('INVOICE-2',153),('INV3',165),('INV-04',169),('INV#5',209),('INV#6',210),('ZAATARINV1',217),('INVJANH#2',224),('INVJNAH#444',247),('INVJNAH#555',15),('INVJNAH#666',16),('INVJNAH#667',17),('INV#777',19),('INV#8776',23),('INV#87767',24),('INV#22868',257),('INV#112344',258),('INV9986',26),('INV17137',27),('INV#77897',28),('INV8876528',29);
create temp view factory as select n,article_code code,count(*) q,sum(price_used) g from cmap join customer_order_bales on order_id=num where num>100 group by 1,2 union all select n,b.article_code,count(*),sum(b.line_total) from cmap join factory_dispatch_trip_financial_bales b on (case when b.dispatch_id between 19 and 22 then 19 else b.dispatch_id end)=num join factory_dispatch_trip_financials f on f.id=b.financial_id and f.snapshot_revision=b.snapshot_revision where b.company_id=12 group by 1,2;
create temp view tot as select n,grand_total t from cmap join customer_orders on id=num where num>100 union all select n,sum(customer_total) from cmap join factory_dispatch_trip_financials on (case when dispatch_id between 19 and 22 then 19 else dispatch_id end)=num where company_id=12 group by 1;
select 'RV',v.id,v.description,e.ledger_account_id,e.supplier_id,e.debit_amount,e.credit_amount,e.narration from vouchers v join voucher_entries e on e.voucher_id=v.id where v.id in (17734,17751,17744,17747,17757,17185,17526) order by 2;
select 'RM',id,source_id,quantity_delta,unit_cost,idempotency_key,occurred_at from canonical_stock_movements where company_id=17 and ((source_type='erp-supplier-return' and source_id in ('24','41','34','37','47')) or id in (114645,114636) or (source_type='container-offload' and source_id='598' and stock_item_id=8228));
select 'RA',batch_id,input_row,return_line_id,requested_quantity,allocated_quantity from erp_supplier_return_allocation_rows where company_id=17 and return_line_id in(24,41,34,37,47);
select 'RI',o.id,count(*),sum(i.quantity),sum(i.total_value),sum(i.value_moved),sum(i.cogs_variance),count(*) filter(where z.quantity<=0),count(*) filter(where i.value_moved<>i.total_value),count(m.id),min(i.id) filter(where i.quantity=1 and z.quantity>0) from container_offloads o join container_offload_items i on i.offload_id=o.id join inventory z on z.location_id=145 and z.stock_item_id=i.stock_item_id left join canonical_stock_movements m on m.source_type='container-offload' and m.source_id=o.id::text and m.stock_item_id=i.stock_item_id and m.company_id=17 where o.id in(598,636,666) group by 2;
select 'RS',n,code,q,g from factory where code in('HMD11106','HMD11102','HMD11115','HMD11003','HMD12587') and n in('INV1','INVOICE-2','INV-04','ZAATARINV1','INVJANH#2','INVJNAH#667');
select 'RT',n,t from tot order by 2;
rollback;
FIX
exec npm start
