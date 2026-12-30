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
select to_regclass('sandbox_jnah_history.zero_residual_before') is null as pending \gset
\if :pending
begin isolation level repeatable read;
set local app.company_scope_maintenance='on';
set local lock_timeout='4s';
lock table inventory in share row exclusive mode;
create temp view zitems as select s.code,i.* from inventory i join stock_items s on i.stock_item_id=s.id where i.company_id=17 and i.location_id=145 and s.code in ('HMD12013','HMD11089');
select 'RZ',* from zitems;
select 'RGL',sum(total_value) from inventory where company_id=17;
select 'RLED',sum(debit_amount-credit_amount) from voucher_entries e join vouchers v on v.id=e.voucher_id where v.company_id=17 and not v.optional and v.deleted_at is null and ledger_account_id=3288;

create table sandbox_jnah_history.zero_residual_before as select * from zitems;
do $$
begin
if (select count(*) from zitems)<>2 or (select count(*) from zitems where quantity=0 and ((code='HMD12013' and total_value=-1.41) or (code='HMD11089' and total_value=-0.47)))<>2 then raise exception 'changed inventory'; end if;
update inventory set total_value=0,average_rate=0,last_updated=now() where id in(select id from zitems) and company_id=17 and location_id=145 and quantity=0;
if (select count(*) from zitems where quantity=0 and total_value=0 and average_rate=0)<>2 then raise exception 'failed'; end if;
end $$;
commit;
begin read only;
set local app.company_scope_maintenance='on';
select 'RB',v.company_id,sum(e.debit_amount-e.credit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.deleted_at is null and not v.optional and ((v.company_id=17 and e.supplier_id=84) or (v.company_id=13 and e.ledger_account_id=4896) or (v.company_id=12 and e.ledger_account_id=845)) group by 2;
select 'RC',count(*),count(reversal_of_voucher_id) from vouchers where company_id=17;
select 'RZERO',count(*),sum(total_value) from inventory where company_id=17 and location_id=145 and quantity=0 and total_value<>0;
select 'RPOST',z.code,s.name,z.quantity,z.total_value,z.average_rate from zitems z join stock_items s on z.stock_item_id=s.id;
select 'RVALUE',sum(total_value) from inventory where company_id=17;
commit;
\endif
FIX
exec npm start
