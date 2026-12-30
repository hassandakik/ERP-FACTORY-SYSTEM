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
# REF304352
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1
db <<'FIX' || echo 'REF halted'
BEGIN ISOLATION LEVEL REPEATABLE READ;
set local app.company_scope_maintenance='on';
set local lock_timeout='3s';
select (to_regclass('sandbox_jnah_history.ref304352_backup') is null) as pending \gset
\if :pending
lock table inventory,container_offloads,containers,purchase_orders,po_line_items,container_offload_items,canonical_stock_movements,vouchers,voucher_entries in share row exclusive mode;
create temp table oldv as select id,voucher_number,voucher_date,reversal_of_voucher_id,optional,deleted_at from vouchers where company_id=17;
create temp table costs as select i.id,i.stock_item_id k,i.quantity-(i.stock_item_id=8241)::int q,i.value_moved oldval,p.rate+12.38-case when i.stock_item_id=8122 then .07 else 0 end newrate,s.quantity stock,s.total_value val from container_offload_items i join po_line_items p on p.po_id=722 and p.stock_item_id=i.stock_item_id join inventory s on s.stock_item_id=i.stock_item_id and s.location_id=145 and s.company_id=17 where i.offload_id=599;
do $$ begin
if current_database()<>'erp_sandbox' or (select count(*) from costs)<>16 or (select sum(q*newrate) from costs)<>4661.75 or (select sum(oldval) from costs)<>4711.75 or not exists(select 1 from costs where k=8241 and stock=30 and q=3 and val=1855.22) or (select count(*) from vouchers where company_id=17 and not optional and deleted_at is null and ((id=17269 and total_amount=4711.75) or (id=18826 and total_amount=1132.50)))<>2 then raise exception 'scope mismatch';end if; end $$;
create table sandbox_jnah_history.ref304352_backup as
select 'inventory' src,to_jsonb(t) data from inventory t where location_id=145 and stock_item_id in(select k from costs)
union all select 'movement',to_jsonb(t) from canonical_stock_movements t where company_id=17 and source_type='container-offload' and source_id='599'
union all select 'offload',to_jsonb(t) from container_offloads t where id=599
union all select 'items',to_jsonb(t) from container_offload_items t where offload_id=599
union all select 'po',to_jsonb(t) from purchase_orders t where id=722
union all select 'line',to_jsonb(t) from po_line_items t where id=100543
union all select 'container',to_jsonb(t) from containers t where id=702
union all select 'voucher',to_jsonb(t) from vouchers t where id in(17269,18826)
union all select 'entry',to_jsonb(t) from voucher_entries t where voucher_id in(17269,18826);
update po_line_items set quantity=3,line_total=150 where id=100543 and po_id=722 and quantity=4 and stock_item_id=8241;
update purchase_orders set items_total=3560 where company_id=17 and id=722 and voucher_id=17269 and container_id=702 and items_total=3610;
update containers set items_total=3560,grand_total=4661.75,total_kg=case when total_kg>40 then total_kg-40 else total_kg end where id=702 and company_id=17 and container_number='INVJNAH#444' and grand_total=4711.75;
update container_offloads set total_bales=89,additional_cost_per_bale=12.38 where id=599 and container_id=702 and total_bales=90;
update container_offload_items i set quantity=q,rate=newrate,total_value=q*newrate,value_moved=case when stock=0 then oldval else q*newrate end,cogs_variance=case when stock=0 then q*newrate-oldval else 0 end from costs where i.id=costs.id;
update inventory i set quantity=stock-(k=8241)::int,total_value=val+q*newrate-oldval,average_rate=(val+q*newrate-oldval)/(stock-(k=8241)::int),last_updated=now() from costs where i.company_id=17 and i.location_id=145 and i.stock_item_id=k and stock>0;
update canonical_stock_movements m set quantity_delta=q,unit_cost=newrate from costs where m.company_id=17 and m.location_id=145 and m.stock_item_id=k and m.source_type='container-offload' and m.source_id='599';
update vouchers set total_amount=case id when 17269 then 4661.75 else 1182.50 end,description=case when id=18826 then replace(description,'218282.65','218232.65') else description end where company_id=17 and id in(17269,18826);
update voucher_entries e set debit_amount=case when debit_amount>0 then v.total_amount else 0 end,credit_amount=case when credit_amount>0 then v.total_amount else 0 end,base_debit_amount=case when debit_amount>0 then v.total_amount else 0 end,base_credit_amount=case when credit_amount>0 then v.total_amount else 0 end,transaction_debit_amount=case when debit_amount>0 then v.total_amount else 0 end,transaction_credit_amount=case when credit_amount>0 then v.total_amount else 0 end from vouchers v where v.id=e.voucher_id and v.id in(17269,18826) and v.company_id=17;
set constraints all immediate;
select 'RA',sum(total_value),sum(quantity),sum(cogs_variance) from container_offload_items where offload_id=599;
select 'RB',sum(quantity_delta),sum(quantity_delta*unit_cost) from canonical_stock_movements where company_id=17 and source_type='container-offload' and source_id='599';
do $$ begin
if (select sum(quantity) from po_line_items where po_id=722)<>89 or (select sum(line_total) from po_line_items where po_id=722)<>3560 or not exists(select 1 from containers c join purchase_orders p on p.container_id=c.id join container_offloads o on o.container_id=c.id where c.id=702 and p.id=722 and p.items_total=3560 and c.grand_total=4661.75 and o.total_bales=89)
or (select sum(quantity_delta*unit_cost) from canonical_stock_movements where company_id=17 and source_type='container-offload' and source_id='599') is distinct from 4661.75
or (select sum(value_moved+cogs_variance) from container_offload_items where offload_id=599)<>4661.75
or (select sum(i.total_value-c.val) from inventory i join costs c on c.k=i.stock_item_id where i.company_id=17 and i.location_id=145)<>-51.54
or not exists(select 1 from inventory where company_id=17 and location_id=145 and stock_item_id=8241 and quantity=29)
or (select count(*) from (select v.id from vouchers v join voucher_entries e on v.id=e.voucher_id where (v.id=17269 and v.total_amount=4661.75 or v.id=18826 and v.total_amount=1182.50) group by v.id,v.total_amount having sum(e.debit_amount)=v.total_amount and sum(e.credit_amount)=v.total_amount) z)<>2
or (select sum(e.credit_amount-e.debit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.company_id=17 and not v.optional and v.deleted_at is null and e.supplier_id=84) is distinct from 131454.30
or exists(select 1 from oldv b full join (select id,voucher_number,voucher_date,reversal_of_voucher_id,optional,deleted_at from vouchers where company_id=17) v using(id) where b.* is distinct from v.*)
then raise exception 'validation failed';end if;end $$;
\endif
select 'RPOST',c.total_kg,c.grand_total,p.items_total,i.quantity,i.line_total,o.total_bales,o.additional_cost_per_bale from containers c join purchase_orders p on p.container_id=c.id join po_line_items i on i.po_id=p.id join container_offloads o on o.container_id=c.id where c.id=702 and i.id=100543;
select 'RINV',quantity,total_value,average_rate from inventory where company_id=17 and location_id=145 and stock_item_id=8241;
select 'RGL',v.id,v.total_amount,sum(e.debit_amount),sum(e.credit_amount) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.id in(17269,18826,18059) group by 2,3;
select 'RBAL',v.company_id,sum(e.debit_amount-e.credit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.deleted_at is null and not v.optional and ((v.company_id=17 and e.supplier_id=84) or (v.company_id=13 and e.ledger_account_id=4896) or (v.company_id=12 and e.ledger_account_id=845)) group by 2;
select 'RCOUNT',count(*),count(reversal_of_voucher_id) from vouchers where company_id=17;

COMMIT;
FIX
exec npm start
