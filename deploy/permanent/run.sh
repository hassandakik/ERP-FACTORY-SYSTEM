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
with report as (with legacy(num,key) as (values ('INV1',143),('INVOICE-2',153),('INV3',165),('INV-04',169),('INV#5',209),('INV#6',210),('ZAATARINV1',217),('INVJANH#2',224),('INVJNAH#444',247),('INVJNAH#555',15),('INVJNAH#666',16),('INVJNAH#667',17),('INV#777',19),('INV#8776',23),('INV#87767',24),('INV#22868',257),('INV#112344',258),('INV9986',26),('INV17137',27),('INV#77897',28),('INV8876528',29),('JNAH-268-T02',30),('JNAH-987654',31),('JNAH#32',32),('JNAH#33',33),('JNAH#34',34),('JNAH#35',35),('INV-EXTRA',269),('INV-012013',274),('INV-012014',277),('INV8876',262)),
orders as (
 select o.id,o.invoice_number,o.order_date,o.destination,coalesce(case when o.id=265 then 'INV8875527 / INV8876527 / INV8876527-MALI' end,l.num,nullif(trim(o.container_number),''),o.invoice_number) num,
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
), costs as (
 select num,count(*) n,count(*) filter(where b.total_cost is null or b.total_cost<=0) missing,
 round(sum(b.total_cost),2) cost from lines l left join factory_bales b on b.id=l.bale_id and b.company_id=12 group by num
), sold as (
 select num,string_agg(distinct invoice_number,', ') invoice,max(sold_on)::date::text sold_on,string_agg(distinct destination,', ') destination,
 case when count(billed)=count(*) then sum(billed) end billed,sum(goods) goods,bool_or(id=265) split
 from orders group by num
), payments as (
 select company_id,regexp_replace(description,'^(Duties|Transport fees) for container ','') num,
 sum(total_amount) filter(where description like 'Duties%') duty,
 sum(total_amount) filter(where description like 'Transport%') transport,
 string_agg(voucher_number,', ') refs from vouchers
 where company_id in (1,7,9,17,19) and voucher_type='Payment' and not optional and deleted_at is null and description~'^(Duties|Transport fees) for container ' group by 1,2
), shop as (
 select s.num,count(distinct c.id) containers,count(o.id) receipts,
 sum(o.duties) due,sum(o.transport_fees) fare,
 sum(coalesce(p.duty,0)) filter(where o.id is not null or p.refs is not null) duty,
 sum(coalesce(p.transport,0)) filter(where o.id is not null or p.refs is not null) transport,
 string_agg(p.refs,', ') refs,
 bool_and(o.id is not null and o.duties=coalesce(p.duty,0) and o.transport_fees=coalesce(p.transport,0)) matched
 from sold s join containers c on (c.container_number=s.num or (s.split and c.container_number in ('INV8875527','INV8876527','INV8876527-MALI')))
 and c.company_id in (1,7,9,17,19) and c.supplier_id in (27,84) and c.deleted_at is null
 left join container_offloads o on o.container_id=c.id and not o.optional
 left join payments p on p.company_id=c.company_id and p.num=c.container_number
 group by s.num
), external_sale as (
 select c.container_number num,sum(cs.total_amount) revenue from containers c join container_sales cs on cs.container_id=c.id and cs.company_id=13
 join vouchers v on v.id=cs.voucher_id and v.company_id=13 and v.deleted_at is null and not v.optional
 where c.company_id=13 and c.supplier_id=82 and c.status='SOLD' and c.deleted_at is null and cs.currency='USD' group by 1
), summary as (
 select s.*,k.n,k.missing,case when k.missing=0 then cost end actual,
 case when revenue is not null and h.num is null then 0 else duty end duty,
 case when revenue is not null and h.num is null then 0 else transport end transport,
 refs,due,fare,revenue,
 (revenue is not null and h.num is null) or (matched and receipts=containers and containers=case when split then 3 else 1 end) ok
 from sold s join costs k using(num) left join shop h using(num) left join external_sale x using(num)
)
select *,case when ok then billed-goods-duty-transport end profit,
case when ok then billed-actual-duty-transport end factory,
case when ok then revenue-actual-duty-transport end combined
from summary order by sold_on desc,num) select 'RX',count(*),sum(billed),count(profit),sum(profit),sum(duty),sum(transport),count(factory),sum(factory),sum(combined),sum(missing),sum(goods) from report; with report as (with legacy(num,key) as (values ('INV1',143),('INVOICE-2',153),('INV3',165),('INV-04',169),('INV#5',209),('INV#6',210),('ZAATARINV1',217),('INVJANH#2',224),('INVJNAH#444',247),('INVJNAH#555',15),('INVJNAH#666',16),('INVJNAH#667',17),('INV#777',19),('INV#8776',23),('INV#87767',24),('INV#22868',257),('INV#112344',258),('INV9986',26),('INV17137',27),('INV#77897',28),('INV8876528',29),('JNAH-268-T02',30),('JNAH-987654',31),('JNAH#32',32),('JNAH#33',33),('JNAH#34',34),('JNAH#35',35),('INV-EXTRA',269),('INV-012013',274),('INV-012014',277),('INV8876',262)),
orders as (
 select o.id,o.invoice_number,o.order_date,o.destination,coalesce(case when o.id=265 then 'INV8875527 / INV8876527 / INV8876527-MALI' end,l.num,nullif(trim(o.container_number),''),o.invoice_number) num,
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
), costs as (
 select num,count(*) n,count(*) filter(where b.total_cost is null or b.total_cost<=0) missing,
 round(sum(b.total_cost),2) cost from lines l left join factory_bales b on b.id=l.bale_id and b.company_id=12 group by num
), sold as (
 select num,string_agg(distinct invoice_number,', ') invoice,max(sold_on)::date::text sold_on,string_agg(distinct destination,', ') destination,
 case when count(billed)=count(*) then sum(billed) end billed,sum(goods) goods,bool_or(id=265) split
 from orders group by num
), payments as (
 select company_id,regexp_replace(description,'^(Duties|Transport fees) for container ','') num,
 sum(total_amount) filter(where description like 'Duties%') duty,
 sum(total_amount) filter(where description like 'Transport%') transport,
 string_agg(voucher_number,', ') refs from vouchers
 where company_id in (1,7,9,17,19) and voucher_type='Payment' and not optional and deleted_at is null and description~'^(Duties|Transport fees) for container ' group by 1,2
), shop as (
 select s.num,count(distinct c.id) containers,count(o.id) receipts,
 sum(o.duties) due,sum(o.transport_fees) fare,
 sum(coalesce(p.duty,0)) filter(where o.id is not null or p.refs is not null) duty,
 sum(coalesce(p.transport,0)) filter(where o.id is not null or p.refs is not null) transport,
 string_agg(p.refs,', ') refs,
 bool_and(o.id is not null and o.duties=coalesce(p.duty,0) and o.transport_fees=coalesce(p.transport,0)) matched
 from sold s join containers c on (c.container_number=s.num or (s.split and c.container_number in ('INV8875527','INV8876527','INV8876527-MALI')))
 and c.company_id in (1,7,9,17,19) and c.supplier_id in (27,84) and c.deleted_at is null
 left join container_offloads o on o.container_id=c.id and not o.optional
 left join payments p on p.company_id=c.company_id and p.num=c.container_number
 group by s.num
), external_sale as (
 select c.container_number num,sum(cs.total_amount) revenue from containers c join container_sales cs on cs.container_id=c.id and cs.company_id=13
 join vouchers v on v.id=cs.voucher_id and v.company_id=13 and v.deleted_at is null and not v.optional
 where c.company_id=13 and c.supplier_id=82 and c.status='SOLD' and c.deleted_at is null and cs.currency='USD' group by 1
), summary as (
 select s.*,k.n,k.missing,case when k.missing=0 then cost end actual,
 case when revenue is not null and h.num is null then 0 else duty end duty,
 case when revenue is not null and h.num is null then 0 else transport end transport,
 refs,due,fare,revenue,
 (revenue is not null and h.num is null) or (matched and receipts=containers and containers=case when split then 3 else 1 end) ok
 from sold s join costs k using(num) left join shop h using(num) left join external_sale x using(num)
)
select *,case when ok then billed-goods-duty-transport end profit,
case when ok then billed-actual-duty-transport end factory,
case when ok then revenue-actual-duty-transport end combined
from summary order by sold_on desc,num) select 'RY',num,billed,goods,actual,missing,duty,transport,due,fare,revenue,combined from report where revenue is not null or (due is not null and not ok) or missing>0 limit 24;
rollback;
FIX
exec npm start
