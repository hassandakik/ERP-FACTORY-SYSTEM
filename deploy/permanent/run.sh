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
select to_regclass('sandbox_jnah_history.container_match_backup') is null as pending \gset
\if :pending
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
lock table containers,purchase_orders,po_line_items,container_offloads,container_offload_items,inventory,canonical_stock_movements,vouchers,voucher_entries,erp_supplier_return_lines,erp_supplier_return_batches,erp_supplier_return_allocation_rows,container_charges in share row exclusive mode;
create temp table bv as select id,voucher_date,voucher_number,optional,deleted_at,reversal_of_voucher_id from vouchers where company_id=17;
create temp table ct as select * from (values(697,717,598,17185,100,3850.00,1061.25,10.61,38984),(706,726,636,17526,91,3150.00,1123.35,12.34,41818),(751,1018,666,23103,96,4861.00,1046.40,10.90,44418)) t(cid,pid,oidx,vid,qty,g,ch,addcost,roundid);
create temp table changes as select * from (values(24,35371,4,129.99),(41,40233,7,227.49),(34,40236,1,78.40),(37,35351,1,91.68),(47,40232,1,162.43)) a(rid,oiid,nq,relief);
create temp table vids as select vid from ct union select voucher_id from erp_supplier_return_lines where company_id=17 and id in(select rid from changes) union select 18826;
create temp table prev as select i.id,i.stock_item_id k,i.quantity q,i.total_value oldv,i.value_moved moved,i.offload_id oldoff,m.id mid from container_offload_items i join canonical_stock_movements m on m.company_id=17 and m.source_type='container-offload' and m.source_id=i.offload_id::text and m.stock_item_id=i.stock_item_id where i.offload_id in(598,636,666);
create table sandbox_jnah_history.container_match_backup as select 'containers' src,to_jsonb(d) data from containers d where id in (697,706,751)
union all select 'purchase_orders' src,to_jsonb(d) data from purchase_orders d where id in (717,726,1018)
union all select 'po_line_items' src,to_jsonb(d) data from po_line_items d where po_id in(717,726,1018)
union all select 'container_charges' src,to_jsonb(d) data from container_charges d where id=1464
union all select 'container_offloads' src,to_jsonb(d) data from container_offloads d where id in(598,636,666)
union all select 'container_offload_items' src,to_jsonb(d) data from container_offload_items d where id in(select id from prev)
union all select 'inventory' src,to_jsonb(d) data from inventory d where location_id=145 and stock_item_id in(select k from prev)
union all select 'canonical_stock_movements' src,to_jsonb(d) data from canonical_stock_movements d where id in(select mid from prev) or id in(108387,108404)
union all select 'erp_supplier_return_lines' src,to_jsonb(d) data from erp_supplier_return_lines d where company_id=17
union all select 'erp_supplier_return_batches' src,to_jsonb(d) data from erp_supplier_return_batches d where company_id=17
union all select 'erp_supplier_return_allocation_rows' src,to_jsonb(d) data from erp_supplier_return_allocation_rows d where company_id=17
union all select 'vouchers' src,to_jsonb(d) data from vouchers d where id in(select vid from vids)
union all select 'voucher_entries' src,to_jsonb(d) data from voucher_entries d where voucher_id in(select vid from vids);
update po_line_items set po_id=717 where id=102779 and po_id=726 and quantity=3 and stock_item_id=8234;
update po_line_items set rate=rate+10,line_total=line_total+40 where po_id=1018 and id in(131555,131559,131564) and quantity=4;
update purchase_orders set items_total=g from ct where id=pid and company_id=17 and voucher_id=vid;
update containers set items_total=g,charges_total=ch,grand_total=g+ch from ct where id=cid and company_id=17;
update container_charges set amount=1046.40 where id=1464 and container_id=751 and amount=1166.40;
update container_offloads set total_bales=qty,total_charges=ch,additional_cost_per_bale=addcost from ct where id=oidx and container_id=cid;
create temp table calc as select b.*,ct.*,p.rate+addcost+case when b.id=roundid then ch-qty*addcost else 0 end nr from prev b join ct on oidx=case when b.id=41847 then 598 else oldoff end join po_line_items p on p.po_id=pid and p.stock_item_id=k;
update container_offload_items i set offload_id=oidx,rate=nr,total_value=q*nr,value_moved=case when z.quantity=0 then moved else moved+q*nr-oldv end,cogs_variance=case when z.quantity=0 then q*nr-moved else oldv-moved end from calc c join inventory z on z.location_id=145 and z.stock_item_id=k where i.id=c.id;
update canonical_stock_movements m set unit_cost=nr,source_id=oidx::text,idempotency_key=replace(m.idempotency_key,'container-offload:636:', 'container-offload:'||oidx||':'),occurred_at=case when oldoff<>oidx then (select min(occurred_at) from canonical_stock_movements where company_id=17 and source_type='container-offload' and source_id='598') else m.occurred_at end from calc where m.id=mid;
update inventory z set total_value=total_value+d,average_rate=(total_value+d)/quantity,last_updated=now() from (select k,sum(q*nr-oldv) d from calc group by k) t where z.company_id=17 and location_id=145 and stock_item_id=k and quantity>0 and d<>0;
select 'RCOST',oidx,sum(q),sum(nr*q),sum(nr*q-oldv) from calc group by 2;

insert into erp_supplier_return_batches(company_id,request_key,return_date,created_by_user_id,created_by_name,file_name,created_at,reason,total_quantity,supplier_credit_usd,inventory_reduction_usd)
select 17,gen_random_uuid()::text,return_date,created_by_user_id,created_by_name,file_name,created_at,'Container reconciliation: line 34 from batch 5',1,77.63,78.40 from erp_supplier_return_batches where id=5 and company_id=17 returning id as newbatch \gset
update erp_supplier_return_lines l set batch_id=case when rid=34 then :newbatch else batch_id end,quantity=nq,inventory_reduction_usd=relief,source_purchase_rate=i.rate,supplier_credit_usd=nq*i.rate,offload_item_id=oiid,offload_id=o.id,container_id=o.container_id from changes join container_offload_items i on i.id=oiid join container_offloads o on o.id=i.offload_id where l.company_id=17 and l.id=rid and l.stock_item_id=i.stock_item_id;
update erp_supplier_return_allocation_rows set batch_id=case when return_line_id=34 then :newbatch else batch_id end,requested_quantity=1 where company_id=17 and return_line_id in(34,43);
update erp_supplier_return_allocation_rows set allocated_quantity=nq from changes where company_id=17 and return_line_id=rid and rid in(24,41);
update canonical_stock_movements set quantity_delta=-nq,unit_cost=relief/nq from changes where company_id=17 and source_type='erp-supplier-return' and source_id=rid::text and rid in(24,41);
update erp_supplier_return_batches b set total_quantity=q,supplier_credit_usd=s,inventory_reduction_usd=r from (select batch_id,sum(quantity) q,sum(supplier_credit_usd) s,sum(inventory_reduction_usd) r from erp_supplier_return_lines where company_id=17 group by 1) t where b.id=batch_id and b.company_id=17 and b.id in(5,6,:newbatch);
create table sandbox_jnah_history.container_settlement as select n,18826 voucher_id,-ledger_gap amount from recon;
create temp table plan as select l.voucher_id vid,greatest(l.supplier_credit_usd,l.inventory_reduction_usd) amt,format('Supplier return %s x %s from %s (offload #%s)',nq,l.article_code,c.container_number,l.offload_id) descr,l.supplier_credit_usd sc,relief from changes join erp_supplier_return_lines l on l.id=rid join containers c on c.id=l.container_id;
insert into plan(vid,amt) select vid,g+ch from ct where vid<>23103;
insert into plan(vid,amt,descr) select 18826,sum(amount),'Jnah supplier settlement variance: landed costs on supplier returns for matched factory containers' from sandbox_jnah_history.container_settlement;
update vouchers set total_amount=amt,description=coalesce(descr,description) from plan where id=vid and company_id=17;
insert into voucher_entries(company_id,voucher_id,ledger_account_id,narration,debit_amount,credit_amount,transaction_currency,transaction_debit_amount,transaction_credit_amount,base_debit_amount,base_credit_amount,historical_exchange_rate,rate_convention) values(17,17747,4328,'Supplier purchase credit above inventory relief',0,20.56,'USD',0,20.56,0,20.56,1,'IDENTITY');
with x as (select e.id,case when sc is null then case when debit_amount>0 then amt else -amt end when supplier_id=84 then sc when ledger_account_id=3288 then -relief when ledger_account_id=4328 then relief-sc end a,case when sc is null then e.narration when supplier_id=84 then 'Supplier credit: '||descr when ledger_account_id=3288 then 'Inventory shipped back: '||descr else 'Supplier credit variance: '||descr end memo from voucher_entries e join plan on vid=e.voucher_id where e.company_id=17)
update voucher_entries e set narration=memo,debit_amount=greatest(a,0),base_debit_amount=greatest(a,0),transaction_debit_amount=greatest(a,0),credit_amount=greatest(-a,0),base_credit_amount=greatest(-a,0),transaction_credit_amount=greatest(-a,0) from x where e.id=x.id and a is not null;
set constraints all immediate;
select 'RNEG',s.code,i.quantity,i.total_value,b.data->>'total_value' from inventory i join stock_items s on s.id=i.stock_item_id left join sandbox_jnah_history.container_match_backup b on b.src='inventory' and b.data->>'id'=i.id::text where i.location_id=145 and i.total_value<0;
select 'RTOW',n,code,q,g from jlines where code='HMD12587' and n in ('INVJANH#2','INVJNAH#667');
select 'RSET',sum(t)-sum(amount) from tot join sandbox_jnah_history.container_settlement using(n);

do $$
begin
if (select count(*) from recon join sandbox_jnah_history.container_settlement using(n) where dq=0 and dg=0 and gap=0 and ledger_gap+amount=0)<>21 or exists(select from dif where dq<>0 or dg<>0) or (select sum(q) from factory)<>4086 then raise exception 'container mismatch'; end if;
if (select count(*) from plan)<>8 or (select amt from plan where vid=18826)<>1221.53 or exists(select vid from plan left join voucher_entries on voucher_id=vid group by vid,amt having sum(debit_amount) is distinct from amt or sum(credit_amount) is distinct from amt) then raise exception 'voucher mismatch'; end if;
if (select sum(e.credit_amount-e.debit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.deleted_at is null and not v.optional and v.company_id=17 and e.supplier_id=84) is distinct from 131454.30 then raise exception 'balance'; end if;
if (select count(*) from vouchers where company_id=17)<>362 or exists(table bv except select id,voucher_date,voucher_number,optional,deleted_at,reversal_of_voucher_id from vouchers where company_id=17) then raise exception 'metadata'; end if;
if exists(select from ct join container_offload_items on offload_id=oidx group by oidx,qty,g,ch having sum(quantity)<>qty or sum(total_value)<>g+ch) or exists(select from sandbox_jnah_history.container_match_backup join inventory i on i.id=(data->>'id')::int where src='inventory' and (i.quantity<>(data->>'quantity')::numeric or i.total_value<0)) then raise exception 'inventory'; end if;
if exists(select from erp_supplier_return_allocation_rows where company_id=17 group by batch_id,input_row having sum(allocated_quantity)<>max(requested_quantity)) then raise exception 'allocation'; end if;
end $$;
commit;
begin read only; set local app.company_scope_maintenance='on';
select 'RSAVED';

select 'RPLAN',vid,amt,sum(debit_amount),sum(credit_amount) from plan join voucher_entries on voucher_id=vid group by 2,3;
select 'RST',sum(quantity),sum(supplier_credit_usd) from erp_supplier_return_lines where company_id=17;
select 'RNET',sum(q),sum(g),(select sum(t) from tot),(select sum(amount) from sandbox_jnah_history.container_settlement) from factory;
select 'RINV',count(*) from inventory where location_id=145 and total_value<0;
select 'RB',v.company_id,sum(e.debit_amount-e.credit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.deleted_at is null and not v.optional and ((v.company_id=17 and e.supplier_id=84) or (v.company_id=13 and e.ledger_account_id=4896) or (v.company_id=12 and e.ledger_account_id=845)) group by 2;
select 'RC',count(*),count(reversal_of_voucher_id) from vouchers where company_id=17;
select 'RREC',* from recon order by n;
select 'RDEL',* from dif where dq<>0 or dg<>0 limit 25;
select 'RVAL',sum(ledger_gap),sum(abs(gap)),sum(dq),sum(dg),count(*) from recon;
commit;
\endif
FIX
exec npm start
