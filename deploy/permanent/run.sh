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
select 'RD',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name in ('container_sales','vouchers','container_offload_items','intercompany_trades') group by 2;
select 'RE',o.id,o.container_number,o.invoice_number,o.status from customer_orders o where company_id=12 and customer_id=23 and deleted_at is null and (container_number is null or id>=250);
select 'RF',c.company_id,c.supplier_id,c.status,count(*) from containers c where supplier_id in (27,84,82) group by 2,3,4;

select 'RG',c.company_id,c.container_number,o.duties,o.transport_fees,o.office_charges,o.transfer_charges from containers c join container_offloads o on o.container_id=c.id where c.supplier_id in(27,84) and not o.optional order by o.id desc limit 10;

with legacy(num,key) as (values ('INV1',143),('INVOICE-2',153),('INV3',165),('INV-04',169),('INV#5',209),('INV#6',210),('ZAATARINV1',217),('INVJANH#2',224),('INVJNAH#444',247),('INVJNAH#555',15),('INVJNAH#666',16),('INVJNAH#667',17),('INV#777',19),('INV#8776',23),('INV#87767',24),('INV#22868',257),('INV#112344',258),('INV9986',26),('INV17137',27),('INV#77897',28),('INV8876528',29),('JNAH-268-T02',30),('JNAH-987654',31),('JNAH#32',32),('JNAH#33',33),('JNAH#34',34),('JNAH#35',35),('INV-EXTRA',269),('INV-012013',274),('INV-012014',277),('INV8876',262)),
orders as (
 select o.id,o.invoice_number,o.order_date,o.destination,coalesce(l.num,nullif(trim(o.container_number),''),o.invoice_number) num,
 coalesce(f.valuation_date,o.order_date) sold_on,f.id fid,f.snapshot_revision,f.dispatch_id,
 coalesce(f.customer_total,gl.amount) billed,coalesce(f.goods_subtotal,o.subtotal_bales) goods
 from customer_orders o
 left join factory_dispatch_trip_financials f on f.order_id=o.id and f.company_id=12 and f.status in ('POSTED','CONSOLIDATED')
 left join legacy l on l.key=case when f.dispatch_id between 19 and 22 then 19 when f.id is not null then f.dispatch_id else o.id end and (l.key<100)=(f.id is not null)
 left join lateral (
 select sum(e.debit_amount-e.credit_amount) amount from vouchers v join voucher_entries e on e.voucher_id=v.id
 where v.company_id=12 and e.ledger_account_id=845 and not v.optional and v.deleted_at is null
 and (v.voucher_number='INV-GL-12-'||o.id or starts_with(v.voucher_number,'CHARGE-'||o.invoice_number||'-'))
 ) gl on f.id is null
 where o.company_id=12 and o.customer_id=23 and o.deleted_at is null and (f.id is not null or o.status='FINALIZED')
), lines as (
 select o.*,b.bale_id from orders o left join lateral (
 select bale_id from customer_order_bales where order_id=o.id and o.fid is null
 union all select bale_id from factory_dispatch_trip_financial_bales where financial_id=o.fid and snapshot_revision=o.snapshot_revision and company_id=12
 ) b on true
) select 'RA',count(*),sum(billed),string_agg(num,',') filter(where billed is null) from orders;
with legacy(num,key) as (values ('INV1',143),('INVOICE-2',153),('INV3',165),('INV-04',169),('INV#5',209),('INV#6',210),('ZAATARINV1',217),('INVJANH#2',224),('INVJNAH#444',247),('INVJNAH#555',15),('INVJNAH#666',16),('INVJNAH#667',17),('INV#777',19),('INV#8776',23),('INV#87767',24),('INV#22868',257),('INV#112344',258),('INV9986',26),('INV17137',27),('INV#77897',28),('INV8876528',29),('JNAH-268-T02',30),('JNAH-987654',31),('JNAH#32',32),('JNAH#33',33),('JNAH#34',34),('JNAH#35',35),('INV-EXTRA',269),('INV-012013',274),('INV-012014',277),('INV8876',262)),
orders as (
 select o.id,o.invoice_number,o.order_date,o.destination,coalesce(l.num,nullif(trim(o.container_number),''),o.invoice_number) num,
 coalesce(f.valuation_date,o.order_date) sold_on,f.id fid,f.snapshot_revision,f.dispatch_id,
 coalesce(f.customer_total,gl.amount) billed,coalesce(f.goods_subtotal,o.subtotal_bales) goods
 from customer_orders o
 left join factory_dispatch_trip_financials f on f.order_id=o.id and f.company_id=12 and f.status in ('POSTED','CONSOLIDATED')
 left join legacy l on l.key=case when f.dispatch_id between 19 and 22 then 19 when f.id is not null then f.dispatch_id else o.id end and (l.key<100)=(f.id is not null)
 left join lateral (
 select sum(e.debit_amount-e.credit_amount) amount from vouchers v join voucher_entries e on e.voucher_id=v.id
 where v.company_id=12 and e.ledger_account_id=845 and not v.optional and v.deleted_at is null
 and (v.voucher_number='INV-GL-12-'||o.id or starts_with(v.voucher_number,'CHARGE-'||o.invoice_number||'-'))
 ) gl on f.id is null
 where o.company_id=12 and o.customer_id=23 and o.deleted_at is null and (f.id is not null or o.status='FINALIZED')
), lines as (
 select o.*,b.bale_id from orders o left join lateral (
 select bale_id from customer_order_bales where order_id=o.id and o.fid is null
 union all select bale_id from factory_dispatch_trip_financial_bales where financial_id=o.fid and snapshot_revision=o.snapshot_revision and company_id=12
 ) b on true
) select 'RB',count(*),count(distinct bale_id),count(*) filter(where total_cost>0),sum(total_cost) from lines left join factory_bales b on b.id=bale_id;

rollback;
FIX
exec npm start
