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
select to_regclass('sandbox_jnah_history.j667_backup') is null as pending \gset
\if :pending
lock table vouchers,voucher_entries,containers,purchase_orders,po_line_items,container_offload_items,canonical_stock_movements,inventory in share row exclusive mode;
create temp table beforev as select id,voucher_number,voucher_date,optional,deleted_at,reversal_of_voucher_id from vouchers where company_id=17;
create table sandbox_jnah_history.j667_backup as
select 'vouchers' src,to_jsonb(v) data from vouchers v where id in (17526,18826)
union all select 'voucher_entries',to_jsonb(e) from voucher_entries e where voucher_id in(17526,18826)
union all select 'containers',to_jsonb(c) from containers c where id=706
union all select 'purchase_orders',to_jsonb(p) from purchase_orders p where id=726
union all select 'po_line_items',to_jsonb(i) from po_line_items i where id=102770
union all select 'container_offload_items',to_jsonb(o) from container_offload_items o where id=41838
union all select 'inventory',to_jsonb(z) from inventory z where company_id=17 and location_id=145 and stock_item_id=8228
union all select 'canonical_stock_movements',to_jsonb(m) from canonical_stock_movements m where id=114636;
update po_line_items set rate=17.50,line_total=140 where id=102770 and stock_item_id=8228 and po_id=726 and quantity=8 and rate=20 and line_total=160;
update purchase_orders set items_total=3360 where id=726 and container_id=706 and company_id=17 and voucher_id=17526 and items_total=3380;
update containers set items_total=3360,grand_total=4483.35 where id=706 and company_id=17 and container_number='INVJNAH#667' and items_total=3380 and grand_total=4503.35;
update container_offload_items set rate=29.45,total_value=235.60,value_moved=235.60 where id=41838 and stock_item_id=8228 and offload_id=636 and quantity=8 and value_moved=255.60;
update canonical_stock_movements set unit_cost=29.45 where id=114636 and company_id=17 and stock_item_id=8228 and source_id='636' and unit_cost=31.95;
update inventory set total_value=932.56,average_rate=932.56/26,last_updated=now() where company_id=17 and location_id=145 and stock_item_id=8228 and quantity=26 and total_value=952.56;
update vouchers set total_amount=case id when 17526 then 4483.35 else 1202.50 end,description=case when id=18826 then replace(description,'218232.65','218212.65') else description end where company_id=17 and not optional and deleted_at is null and ((id=17526 and total_amount=4503.35) or (id=18826 and total_amount=1182.50));
update voucher_entries e set debit_amount=case when debit_amount>0 then v.total_amount else 0 end,credit_amount=case when credit_amount>0 then v.total_amount else 0 end,base_debit_amount=case when debit_amount>0 then v.total_amount else 0 end,base_credit_amount=case when credit_amount>0 then v.total_amount else 0 end,transaction_debit_amount=case when debit_amount>0 then v.total_amount else 0 end,transaction_credit_amount=case when credit_amount>0 then v.total_amount else 0 end from vouchers v where v.id=e.voucher_id and v.company_id=17 and v.id in(17526,18826);
set constraints all immediate;
do $$ begin
if (select count(*) from sandbox_jnah_history.j667_backup)<>12 or not exists(select 1 from containers c join purchase_orders p on p.container_id=c.id where c.id=706 and c.grand_total=4483.35 and p.id=726 and p.items_total=3360)
or (select sum(line_total) from po_line_items where po_id=726) is distinct from 3360
or (select sum(total_value) from container_offload_items where offload_id=636) is distinct from 4483.35
or not exists(select 1 from inventory where company_id=17 and location_id=145 and stock_item_id=8228 and quantity=26 and total_value=932.56)
or not exists(select 1 from canonical_stock_movements where id=114636 and unit_cost=29.45 and quantity_delta=8)
or (select count(*) from (select v.id from vouchers v join voucher_entries e on v.id=e.voucher_id where (v.id=17526 and v.total_amount=4483.35 or v.id=18826 and v.total_amount=1202.50) group by v.id,v.total_amount having sum(e.debit_amount)=v.total_amount and sum(e.credit_amount)=v.total_amount) z)<>2
or (select sum(e.credit_amount-e.debit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.company_id=17 and not v.optional and v.deleted_at is null and e.supplier_id=84) is distinct from 131454.30
or exists(select 1 from beforev b full join (select id,voucher_number,voucher_date,optional,deleted_at,reversal_of_voucher_id from vouchers where company_id=17) v using(id) where b.* is distinct from v.*)
then raise exception 'verification failed'; end if;end $$;
\endif
commit;
begin read only;set local app.company_scope_maintenance='on';
select 'RPO',c.id,c.items_total,c.charges_total,c.grand_total,p.id,p.po_number,p.items_total,p.voucher_id,i.id,i.quantity,i.rate,i.line_total,o.id,o.total_bales,o.additional_cost_per_bale,oi.id,oi.quantity,oi.rate,oi.total_value,oi.value_moved,oi.cogs_variance,s.id,z.quantity,z.average_rate,z.total_value from containers c join purchase_orders p on c.id=p.container_id join po_line_items i on i.po_id=p.id join stock_items s on s.id=i.stock_item_id join container_offloads o on o.container_id=c.id join container_offload_items oi on oi.offload_id=o.id and oi.stock_item_id=s.id join inventory z on z.stock_item_id=s.id and z.location_id=145 where c.company_id=17 and c.container_number='INVJNAH#667' and s.code='HMD12092';
select 'RGL',v.id,v.voucher_number,v.total_amount,v.optional,v.deleted_at,e.ledger_account_id,e.supplier_id,e.debit_amount,e.credit_amount,e.base_debit_amount,e.base_credit_amount,e.transaction_debit_amount,e.transaction_credit_amount,v.description from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=17 and (v.id=18826 or v.description ilike '%JNAH#667%');
select 'RF',d.unit_price,count(*),sum(d.line_total),f.goods_subtotal,f.customer_total from factory_dispatch_trip_financial_bales d join factory_dispatch_trip_financials f on f.id=d.financial_id and d.snapshot_revision=f.snapshot_revision where d.company_id=12 and d.dispatch_id=17 and d.article_code='HMD12092' group by 2,5,6;
select 'RM',m.id,m.quantity_delta,m.unit_cost from canonical_stock_movements m join stock_items s on s.id=m.stock_item_id where m.company_id=17 and m.source_type='container-offload' and m.source_id='636' and s.code='HMD12092';
select 'RB',v.company_id,sum(e.debit_amount-e.credit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.deleted_at is null and not v.optional and ((v.company_id=17 and e.supplier_id=84) or (v.company_id=13 and e.ledger_account_id=4896) or (v.company_id=12 and e.ledger_account_id=845)) group by 2;
select 'RC',count(*),count(reversal_of_voucher_id) from vouchers where company_id=17;select 'RALL',count(*),sum(c.items_total),sum(c.grand_total),sum(o.total_bales) from containers c join container_offloads o on o.container_id=c.id where c.id in(select id from sandbox_jnah_history.original_containers);
select 'RFACT',sum(total_qty_bales),sum(subtotal_bales),sum(grand_total) from customer_orders where id in(select id from sandbox_jnah_history.original_orders);
select 'RRET',sum(quantity),sum(supplier_credit_usd),sum(inventory_reduction_usd) from erp_supplier_return_lines where company_id=17;
with j as (select s.code,sum(i.quantity) q from po_line_items i join stock_items s on s.id=i.stock_item_id where i.po_id in(select id from sandbox_jnah_history.original_pos) group by 1),r as (select article_code code,sum(quantity) q from erp_supplier_return_lines where company_id=17 group by 1), f as(select code,sum(q) q from (select article_code code,count(*) q from customer_order_bales where order_id in(select id from sandbox_jnah_history.original_orders) group by 1 union all select d.article_code,count(*) from factory_dispatch_trip_financial_bales d join factory_dispatch_trip_financials t on t.id=d.financial_id and t.snapshot_revision=d.snapshot_revision where d.company_id=12 and d.dispatch_id=29 group by 1) z group by 1)
select 'RDIFF',count(*),sum(abs(coalesce(j.q,0)-coalesce(r.q,0)-coalesce(f.q,0))) from j full join r using(code) full join f using(code);
select 'R636',sum(quantity),sum(total_value),sum(value_moved),sum(cogs_variance) from container_offload_items where offload_id=636;
select 'R29',goods_subtotal,customer_total from factory_dispatch_trip_financials where company_id=12 and dispatch_id=29;
select 'RZERO',bale_reference from factory_dispatch_trip_financial_bales where company_id=12 and dispatch_id=17 and article_code='HMD12092' and line_total=0;
commit;
FIX
exec npm start
