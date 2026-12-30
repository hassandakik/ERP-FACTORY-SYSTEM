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
# sandbox audit
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1
db <<'AUDIT' || echo "audit halted"
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL app.company_scope_maintenance='on';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='45s';
CREATE TEMP VIEW active_lines AS SELECT v.company_id co,v.voucher_type typ,e.* FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id WHERE v.company_id IN(12,13,17) AND v.deleted_at IS NULL AND NOT v.optional;
CREATE TEMP VIEW balances AS SELECT co,k,a,sum(debit_amount-credit_amount) bal FROM active_lines CROSS JOIN LATERAL (VALUES ('L',ledger_account_id),('S',supplier_id),('B',bank_account_id),('A',fixed_asset_id),('E',employee_id),('F',factory_supplier_id),('C',coalesce(customer_id,case when co=12 then case ledger_account_id when 845 then 23 when 2680 then 41 end end))) q(k,a) WHERE a IS NOT NULL GROUP BY co,k,a;
CREATE TEMP TABLE prior AS SELECT * FROM balances;
CREATE TEMP TABLE beforev AS SELECT id,voucher_number,voucher_date,reversal_of_voucher_id,optional,deleted_at,total_amount FROM vouchers WHERE company_id IN(12,13,17);
CREATE TEMP TABLE beforelines AS SELECT id,voucher_id,debit_amount,credit_amount FROM active_lines;
CREATE TEMP TABLE jf AS select id from customer_orders where company_id=12 and customer_id=41 and deleted_at is null and status='FINALIZED';
CREATE TEMP TABLE jp AS select c.id,p.id pid,p.voucher_id vid from containers c join purchase_orders p on p.container_id=c.id join container_offloads o on o.container_id=c.id where c.company_id=17 and c.supplier_id=28 and p.company_id=17 and p.supplier_id=28 and c.deleted_at is null and c.status='OFFLOADED' and o.location_id=145;
select 'JD0',co,k,a,bal from prior where (co=12 and (k='L' and a in(2680,845) or k='C' and a in(23,41))) or (co=13 and (k='L' and a=4896 or k='S' and a=82)) or (co=17 and k='S' and a in(28,84));
select 'JD1',customer_id,reference_type,count(*),sum(debit_amount),sum(credit_amount),sum(case when side='Dr' then amount else -amount end) from customer_balances where company_id=12 and customer_id in(23,41) group by 2,3;
select 'JD2',customer_id,sum(net_amount_usd),count(*) from factory_ledger_customer_movements where company_id=12 and customer_id in(23,41) group by 2;
select 'JD3',co,voucher_id,ledger_account_id,customer_id,supplier_id,debit_amount,credit_amount from active_lines where voucher_id in(23188,23189);
select 'JD4',count(*),sum(debit_amount),sum(credit_amount) from active_lines where co=12 and customer_id=41 and ledger_account_id is null;
select 'JD5',jsonb_object_keys(snapshot::jsonb) from (select snapshot from factory_invoice_document_snapshots where order_id in(select id from jf) limit 1) s;
select 'JD6',typ,count(*),sum(debit_amount),sum(credit_amount) from active_lines where co=17 and supplier_id=28 group by 2;
DO $$ BEGIN update containers set supplier_id=84 where company_id=17 and id in(select id from jp); raise notice 'JDOK0'; exception when others then raise notice 'JDFAIL0 %',SQLERRM; END $$;
DO $$ BEGIN 
update purchase_orders set supplier_id=84 where company_id=17 and id in(select pid from jp); raise notice 'JDOK1'; exception when others then raise notice 'JDFAIL1 %',SQLERRM; END $$;
DO $$ BEGIN 
update voucher_entries set supplier_id=84 where id in(select id from active_lines where co=17 and supplier_id=28); raise notice 'JDOK2'; exception when others then raise notice 'JDFAIL2 %',SQLERRM; END $$;
DO $$ BEGIN 
update voucher_entries set ledger_account_id=845,customer_id=23 where id in(select id from active_lines where co=12 and (ledger_account_id=2680 or customer_id=41)); raise notice 'JDOK3'; exception when others then raise notice 'JDFAIL3 %',SQLERRM; END $$;
DO $$ BEGIN 
update customer_orders set customer_id=23 where company_id=12 and id in(select id from jf); raise notice 'JDOK4'; exception when others then raise notice 'JDFAIL4 %',SQLERRM; END $$;
DO $$ BEGIN 
update customer_balances set customer_id=23 where company_id=12 and customer_id=41; raise notice 'JDOK5'; exception when others then raise notice 'JDFAIL5 %',SQLERRM; END $$;
DO $$ BEGIN 
update factory_invoice_loading_sessions set customer_id=23 where company_id=12 and customer_id=41 and invoice_id in(select id from jf); raise notice 'JDOK6'; exception when others then raise notice 'JDFAIL6 %',SQLERRM; END $$;
DO $$ BEGIN 
update customer_dispatch_batches set customer_id=23 where company_id=12 and customer_id=41 and final_order_id in(select id from jf); raise notice 'JDOK7'; exception when others then raise notice 'JDFAIL7 %',SQLERRM; END $$;
ROLLBACK;
AUDIT
exec npm start
