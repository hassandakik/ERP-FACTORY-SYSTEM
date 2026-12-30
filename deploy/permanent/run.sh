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
begin read only;set local app.company_scope_maintenance='on';
select 'RV',v.company_id,v.id,v.voucher_date,v.voucher_type,left(regexp_replace(v.description,'\s+',' ','g'),60),string_agg(concat(e.ledger_account_id,'/',e.supplier_id,'/',e.bank_account_id,'=',e.debit_amount-e.credit_amount),',') from vouchers v join voucher_entries e on v.id=e.voucher_id where not v.optional and v.deleted_at is null and v.id in(select voucher_id from voucher_entries where (company_id=13 and ledger_account_id in(4896,4799)) or (company_id=17 and supplier_id=84 and v.voucher_type not in('Purchase') and v.description!~*'supplier return')) group by v.id order by v.company_id,v.voucher_date;
select 'RT',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='sandbox_jnah_history' and table_name in ('linked_history','after_balances','before_balances') group by 2;
rollback;
FIX
exec npm start
