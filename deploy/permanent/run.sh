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
DO $$
BEGIN
IF (SELECT count(*) FROM jp)<>21 OR (SELECT count(*) FROM jf)<>13 OR (SELECT count(*) FROM active_lines WHERE co=17 AND supplier_id=28)<>74 OR (SELECT count(*) FROM active_lines WHERE co=12 AND (ledger_account_id=2680 OR customer_id=41))<>65 OR EXISTS(SELECT 1 FROM intercompany_trades WHERE physical_container_id IN(SELECT id FROM jp)) THEN RAISE EXCEPTION 'unexpected scope'; END IF;
IF EXISTS(SELECT 1 FROM active_lines WHERE co=12 AND (ledger_account_id=2680 OR customer_id=41) AND (ledger_account_id<>2680 OR customer_id<>41 OR supplier_id is not null OR bank_account_id is not null OR employee_id is not null OR fixed_asset_id is not null)) THEN RAISE EXCEPTION 'mixed accounts'; END IF;
END $$;
select 'JK1',co,voucher_id,ledger_account_id,customer_id,supplier_id,debit_amount,credit_amount from active_lines where voucher_id in(23187,23188,23189);
select 'JK2',a,co,bal from prior where k='L' and a in (845,2680,4896);
select 'JK3',co,count(*),sum(debit_amount),sum(credit_amount) from active_lines where co=12 and (customer_id=41 or ledger_account_id=2680) and voucher_id<>23187 group by 1,2;
select 'JK4',v.id,v.voucher_type,v.total_amount,v.optional from vouchers v where id in(23187,23189);
select 'JK5',id,customer_id from factory_invoice_loading_sessions where company_id=12 and customer_id=41 and invoice_id not in(select id from jf);
select 'JK6',count(*),sum(c.grand_total),sum(c.items_total),sum(o.total_bales) from jp join containers c on c.id=jp.id join container_offloads o on o.container_id=jp.id;
select 'JK7',count(*) from voucher_entries e join vouchers v on e.voucher_id=v.id where v.company_id=12 and e.ledger_account_id=845 and e.customer_id is null and v.deleted_at is null and not v.optional;
select 'JK8',count(*) from customer_orders o join factory_invoice_document_snapshots d on d.order_id=o.id where o.id in(select id from jf) and d.snapshot->>'customerName' ilike '%jnah%';
select 'JK9',co,typ,count(*),sum(debit_amount),sum(credit_amount) from active_lines where co=17 and supplier_id=28 and voucher_id<>23189 group by 2,3;
select 'JK10',count(*) from pg_trigger where tgname in ('factory_dispatch_final_order_source_guard','factory_dispatch_source_voucher_entries_guard','factory_dispatch_final_voucher_entries_guard') and tgenabled='O';
update vouchers set optional=true where id in(23187,23189) and company_id in(12,17);
select 'JK11',count(*) from vouchers where id in(23187,23189) and optional;
ROLLBACK;
AUDIT
exec npm start
