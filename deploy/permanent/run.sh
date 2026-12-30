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
db <<'VERIFY'
begin read only;
set local app.company_scope_maintenance='on';
select 'JV1',count(*),sum(items_total),sum(grand_total) from containers where company_id=17 and supplier_id=84 and id in(select id from sandbox_jnah_history.original_containers);
select 'JV2',count(*),sum(grand_total) from customer_orders where company_id=12 and customer_id=23 and id in(select id from sandbox_jnah_history.original_orders);
select 'JV3',count(*) from vouchers where company_id in(12,13,17);
select 'JV4',count(*) from pg_trigger where tgname in ('factory_dispatch_final_order_source_guard','factory_dispatch_source_voucher_entries_guard','factory_dispatch_final_voucher_entries_guard') and tgenabled='O';
select 'JV5',v.company_id,e.supplier_id,e.ledger_account_id,sum(e.debit_amount-e.credit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where not v.optional and v.deleted_at is null and ((v.company_id=12 and e.ledger_account_id in (2680,845)) or (v.company_id=13 and (e.ledger_account_id=4896 or e.supplier_id=82)) or (v.company_id=17 and e.supplier_id in(28,84))) group by 2,3,4;
commit;
VERIFY
exec npm start
