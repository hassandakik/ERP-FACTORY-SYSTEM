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
select to_regclass('sandbox_jnah_history.angola206_before') is null as pending \gset
\if :pending
begin isolation level repeatable read;
set local app.company_scope_maintenance='on';
set local lock_timeout='4s';
lock table customer_orders,customer_order_bales,vouchers,voucher_entries,containers,purchase_orders,container_sales in share row exclusive mode;
create temp view ab as select coalesce(sum(debit_amount-credit_amount) filter(where e.company_id=12 and (e.ledger_account_id=845 or e.customer_id=23)),0) hd,coalesce(sum(debit_amount-credit_amount) filter(where e.company_id=12 and (e.ledger_account_id=3847 or e.customer_id=42)),0) fa,sum(debit_amount-credit_amount) filter(where e.company_id=13 and (e.ledger_account_id=4777 or e.customer_id=58)) ac,sum(credit_amount-debit_amount) filter(where e.company_id=13 and e.supplier_id=82)-4999.99 hmd,sum(credit_amount-debit_amount) filter(where e.ledger_account_id=4776) profit from vouchers v join voucher_entries e on v.id=e.voucher_id where v.company_id in(12,13) and not v.optional and v.deleted_at is null;
create temp table beforebal as select * from ab;
select 'RBEFORE',* from ab;
create table sandbox_jnah_history.angola206_before as select 'orders' src,to_jsonb(o) data from customer_orders o where id=206 union all select 'vouchers',to_jsonb(v) from vouchers v where id in(18400,18401,18402,18483,18598,21472,20696) union all select 'entries',to_jsonb(e) from voucher_entries e where voucher_id in(18400,18401,18402,18483,18598,21472,20696) union all select 'balances',to_jsonb(a) from ab a;
update customer_orders set customer_id=23,updated_at=now() where id=206 and customer_id=42 and company_id=12 and grand_total=21286 and invoice_number='INV-011995';
update voucher_entries set ledger_account_id=845,customer_id=23 where company_id=12 and id in(63688,63684,63686,64224) and ledger_account_id=3847 and customer_id=42;
update vouchers set optional=true where id=18483 and company_id=12 and total_amount=21286 and voucher_number='JV-12-2026-000038';
insert into stock_groups(company_id,code,name) select 13,'AS','AS' where not exists(select from stock_groups where company_id=13 and name='AS');
insert into stock_items(company_id,code,name,uom,stock_group_id)
select 13,b.article_code,min(b.bale_name),'BL',case when article_code='AS10043' then (select id from stock_groups where company_id=13 and name='AS') else 166 end from customer_order_bales b where order_id=206 and article_code in('AS10043','HMD11126') and not exists(select from stock_items s where s.company_id=13 and s.code=b.article_code) group by article_code;
insert into containers(company_id,container_number,supplier_id,status,import_date,items_total,charges_total,grand_total,shop_name) values(13,'CAAU5989692',82,'SOLD','2026-11-26',17445,3841,21286,'ANGOLA NEW 2025') returning id as cid \gset
insert into purchase_orders(company_id,po_number,container_id,supplier_id,items_total,freight,other_charges,document_charges,surcharge,fumigation,discount,freight_paid_by,status) values(13,'INV-011995',:cid,82,17445,2915,741,185,0,0,0,'supplier','Closed') returning id as pid \gset
insert into po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) select :pid,s.id,s.name,count(*),b.price_used,sum(b.price_used) from customer_order_bales b join stock_items s on s.code=b.article_code and s.company_id=13 and s.deleted_at is null where order_id=206 group by s.id,b.price_used;
insert into container_charges(container_id,charge_type,amount,charge_name) values(:cid,'Freight',2915,'Freight'),(:cid,'Other Charges',741,'Clearance'),(:cid,'Document Charges',185,'Documentation');
insert into container_sales(company_id,container_id,customer_id,sale_date,container_cost,commission,commission_account_id,total_amount,voucher_id,notes,currency,invoice_number) values(13,:cid,58,'2026-11-26',21286,0,4776,21286,21472,'CAAU5989692 / INV-011995. Existing Angola charge JV-13-2026-000167. Original purchase JV-1-2026-000067 included in HMD centralization.','USD','INV-011995');
create table sandbox_jnah_history.angola206_links as select 206 factory_order,:cid container_id,:pid po_id,18482 original_purchase_journal,20696 supplier_centralization,21472 sale_journal,18483 optional_transfer;
set constraints all immediate;
create temp view av as select c.id,c.status,p.id pid,cs.customer_id,cs.commission_account_id,cs.total_amount,sum(i.quantity) qty,sum(i.line_total) goods,(select sum(amount) from container_charges where container_id=c.id) charges from containers c join purchase_orders p on p.container_id=c.id join po_line_items i on i.po_id=p.id join container_sales cs on cs.container_id=c.id where c.company_id=13 and c.container_number='CAAU5989692' and cs.voucher_id=21472 and p.supplier_id=82 group by c.id,p.id,cs.id;
do $$
begin
if exists(table beforebal except table ab) or not exists(select from ab where ac=277443.77 and fa=0 and hd=2491732.94 and hmd=2491732.95 and profit=10000) then raise exception 'balances';end if;
if not exists(select from av where qty=589 and goods=17445 and charges=3841 and total_amount=21286 and customer_id=58 and commission_account_id=4776) or not exists(select from customer_orders where id=206 and customer_id=23) or (select count(*) from vouchers where company_id in(12,13))<>7065 or (select sum(debit_amount) from voucher_entries where id in(63688,63684,63686,64224) and ledger_account_id=845)<>21286 then raise exception 'verification';end if;
end $$;
commit;
begin read only; set local app.company_scope_maintenance='on';
select 'RPOST',* from ab;
select 'RDETAIL',* from av;
select 'RB',e.company_id,e.ledger_account_id,e.supplier_id,sum(e.debit_amount-e.credit_amount) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.deleted_at is null and not v.optional and (e.ledger_account_id in(4777,3847,845,4745,4776) or e.supplier_id=82) group by 2,3,4;
select 'RN',company_id,count(*),count(reversal_of_voucher_id) from vouchers where company_id in(12,13) group by 2;
commit;
\endif
FIX
exec npm start
