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
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL app.company_scope_maintenance='on';
select 'JA1',v.company_id,e.supplier_id,e.ledger_account_id,e.customer_id,count(*),sum(e.debit_amount),sum(e.credit_amount) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.deleted_at is null and not v.optional and ((v.company_id=12 and (e.customer_id in(23,41) or e.ledger_account_id in(2680,845))) or (v.company_id=17 and e.supplier_id in(28,84)) or (v.company_id=13 and (e.supplier_id=82 or e.ledger_account_id=4896))) group by 2,3,4,5;
select 'JA2',company_id,id,ledger_account_id,opening_balance,opening_balance_side from suppliers where id in(28,84,82);
select 'JA3',company_id,id,ledger_account_id,opening_balance,opening_balance_side from customers where id in(23,41);
select 'JA4',tablename from pg_tables where schemaname='public' and tablename like 'intercompany%';
select 'JA5',c.company_id,c.supplier_id,c.status,count(*),sum(c.items_total),sum(c.grand_total),count(p.voucher_id) from containers c left join purchase_orders p on c.id=p.container_id where c.deleted_at is null and (c.company_id=17 or (c.company_id=13 and c.supplier_id=82)) group by 2,3,4;
select 'JA6',v.voucher_type,count(*),sum(e.debit_amount),sum(e.credit_amount) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=17 and e.supplier_id=28 and v.deleted_at is null and not v.optional group by 2;
select 'JA7',v.id,v.voucher_number,e.customer_id,e.ledger_account_id,e.supplier_id,e.debit_amount,e.credit_amount from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=12 and v.id in(select voucher_id from voucher_entries where customer_id=41 and ledger_account_id is null) and v.deleted_at is null;
select 'JA8',company_id,status,count(*),sum(subtotal_bales),sum(grand_total) from customer_orders where company_id=12 and customer_id=41 and deleted_at is null group by 2,3;
ROLLBACK;
AUDIT
exec npm start
