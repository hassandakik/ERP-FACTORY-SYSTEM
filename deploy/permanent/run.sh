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
set transaction read only;
select 'RPOST',c.total_kg,c.grand_total,p.items_total,i.quantity,i.line_total,o.total_bales,o.additional_cost_per_bale from containers c join purchase_orders p on p.container_id=c.id join po_line_items i on i.po_id=p.id join container_offloads o on o.container_id=c.id where c.id=702 and i.id=100543;
select 'RINV',quantity,total_value,average_rate from inventory where company_id=17 and location_id=145 and stock_item_id=8241;
select 'RGL',v.id,v.total_amount,sum(e.debit_amount),sum(e.credit_amount) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.id in(17269,18826,18059) group by 2,3;
select 'RBAL',v.company_id,sum(e.debit_amount-e.credit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.deleted_at is null and not v.optional and ((v.company_id=17 and e.supplier_id=84) or (v.company_id=13 and e.ledger_account_id=4896) or (v.company_id=12 and e.ledger_account_id=845)) group by 2;
select 'RCOUNT',count(*),count(reversal_of_voucher_id) from vouchers where company_id=17;
select 'RBACK',count(*) from sandbox_jnah_history.ref304352_backup;
select 'RVALUE',sum(total_value),sum(value_moved),sum(cogs_variance) from container_offload_items where offload_id=599;
ROLLBACK;
FIX
exec npm start
