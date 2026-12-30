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
begin isolation level repeatable read;
set local app.company_scope_maintenance='on';
set local lock_timeout='4s';
create temp table cmap(n text primary key,num int);insert into cmap values ('INV1',143),('INVOICE-2',153),('INV3',165),('INV-04',169),('INV#5',209),('INV#6',210),('ZAATARINV1',217),('INVJANH#2',224),('INVJNAH#444',247),('INVJNAH#555',15),('INVJNAH#666',16),('INVJNAH#667',17),('INV#777',19),('INV#8776',23),('INV#87767',24),('INV#22868',257),('INV#112344',258),('INV9986',26),('INV17137',27),('INV#77897',28),('INV8876528',29);
create temp view factory as select n,article_code code,count(*) q,sum(price_used) g from cmap join customer_order_bales on order_id=num where num>100 group by 1,2 union all select n,b.article_code,count(*),sum(b.line_total) from cmap join factory_dispatch_trip_financial_bales b on (case when b.dispatch_id between 19 and 22 then 19 else b.dispatch_id end)=num join factory_dispatch_trip_financials f on f.id=b.financial_id and f.snapshot_revision=b.snapshot_revision where b.company_id=12 group by 1,2;
create temp view tot as select n,grand_total t from cmap join customer_orders on id=num where num>100 union all select n,sum(customer_total) from cmap join factory_dispatch_trip_financials on (case when dispatch_id between 19 and 22 then 19 else dispatch_id end)=num where company_id=12 group by 1;
create temp view jlines as select c.container_number n,s.code,sum(i.quantity) q,sum(i.line_total) g from sandbox_jnah_history.original_pos p join containers c on c.id=p.container_id join po_line_items i on i.po_id=p.id join stock_items s on s.id=i.stock_item_id group by 1,2;
create temp view rtn as select c.container_number n,l.article_code code,sum(l.quantity) q,sum(l.quantity*i.rate) g,sum(l.supplier_credit_usd) cr from erp_supplier_return_lines l join containers c on c.id=l.container_id join purchase_orders p on p.container_id=c.id and p.company_id=17 join po_line_items i on i.po_id=p.id and i.stock_item_id=l.stock_item_id where l.company_id=17 group by 1,2;
create temp view dif as select n,code,coalesce(j.q,0)-coalesce(r.q,0)-coalesce(f.q,0) dq,coalesce(j.g,0)-coalesce(r.g,0)-coalesce(f.g,0) dg from jlines j full join rtn r using(n,code) full join factory f using(n,code);
create temp view recon as select n,sum(abs(dq)) dq,sum(abs(dg)) dg, c.grand_total-coalesce((select sum(g) from rtn r where r.n=d.n),0)-t.t gap,c.grand_total-coalesce((select sum(cr) from rtn r where r.n=d.n),0)-t.t ledger_gap from dif d join tot t using(n) join containers c on c.company_id=17 and c.container_number=d.n and c.deleted_at is null group by n,c.grand_total,t.t;
select 'RREC',* from recon order by n;
select 'RDEL',* from dif where dq<>0 or dg<>0 limit 25;
select 'RVAL',sum(ledger_gap),sum(abs(gap)),sum(dq),sum(dg),count(*) from recon;
select 'RE',id,company_id,transaction_currency,historical_exchange_rate,rate_convention,ledger_account_id from voucher_entries where voucher_id=17747;
select 'RKEY',indexdef from pg_indexes where tablename='erp_supplier_return_lines';
select 'RITEM',i.id,i.stock_item_id,i.quantity,i.rate,i.total_value,i.value_moved,z.quantity,z.total_value from container_offload_items i join inventory z on z.location_id=145 and z.stock_item_id=i.stock_item_id where i.offload_id in (598,636,666) and (i.total_value<>i.value_moved or z.quantity=0);
select 'RDIS',d.article_code,d.unit_price,count(*) from factory_dispatch_trip_financial_bales d where d.company_id=12 and d.dispatch_id=28 and d.article_code in ('HMD11123','HMD11291','HMD12003') group by 2,3;
select 'RCON',conname,pg_get_constraintdef(oid) from pg_constraint where conrelid='erp_supplier_return_lines'::regclass and contype='c';rollback;
FIX
exec npm start
