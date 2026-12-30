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
db <<'FIX' || echo RFAIL
begin read only; set local app.company_scope_maintenance='on';
select 'RH',count(*),sum(grand_total),trading_summary_voucher_id from sandbox_jnah_history.linked_history group by 4;
select 'RA',v.id,v.voucher_date,e.ledger_account_id,e.customer_id,e.debit_amount-e.credit_amount,v.description from voucher_entries e join vouchers v on v.id=e.voucher_id where v.company_id=12 and e.ledger_account_id=845 and v.id in(12763,18674,18701,19011,14313,14713);
select 'RV',v.id,v.voucher_number,v.total_amount,v.description,account_statement_handover_voucher_held(v.id) from vouchers v where id in(23188,23381,24179,24464);
select 'RB',id,name from ledger_accounts where id in(4779,439,4821,4816,4794,183,4896);
select 'RC',v.id,v.voucher_number,e.debit_amount-e.credit_amount,v.description from vouchers v join voucher_entries e on e.voucher_id=v.id where e.ledger_account_id=4779 and not v.optional and v.deleted_at is null and v.voucher_date>='2026-12-10' order by v.id desc limit 12;
select 'RT',e.id,e.narration from voucher_entries e where voucher_id=23188;rollback;
FIX
exec npm start
