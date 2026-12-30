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
db <<'FIX' || echo 'RFAIL'
select to_regclass('sandbox_jnah_history.trade206_split') is null as pending \gset
\if :pending
begin isolation level repeatable read;
set local app.company_scope_maintenance='on';
set local lock_timeout='5s';
create temp view totals as select ledger_account_id,e.supplier_id,customer_id,sum(debit_amount-credit_amount) net from voucher_entries e join vouchers v on v.id=e.voucher_id where v.company_id=13 and not v.optional and v.deleted_at is null group by 1,2,3;
create temp table opening as table totals;
create table sandbox_jnah_history.trade206_split as select to_jsonb(v) header,to_jsonb(e) line from vouchers v join voucher_entries e on e.voucher_id=v.id where v.id in(20696,21472);
select 'RG',id,account_statement_handover_voucher_held(id) from vouchers where id in(21472,20696);
update vouchers set voucher_type='Sales',description='Container sale CAAU5989692 to ANGOLA NEW 2025 / INV-011995 · '||description where id=21472 and company_id=13 and voucher_type='Journal' and total_amount=21286;
update vouchers set total_amount=2124598.15,description=description||' (CAAU5989692 separated into PU-13-CAAU5989692)' where id=20696 and company_id=13 and total_amount=2145884.15;
update voucher_entries set debit_amount=2124598.15,transaction_debit_amount=2124598.15,base_debit_amount=2124598.15 where id=69479 and voucher_id=20696 and debit_amount=2145884.15;
update voucher_entries set credit_amount=2124598.15,transaction_credit_amount=2124598.15,base_credit_amount=2124598.15 where id=69478 and voucher_id=20696 and credit_amount=2145884.15;
insert into vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount,description,optional,source_module,currency,posted_by_engine) values(13,'PU-13-CAAU5989692','Purchase','2026-11-26',21286,'HMD • CAAU5989692 • INV-011995 • split from JV-13-2026-000020',false,'ERP','USD',true) returning id as pid \gset
insert into voucher_entries(company_id,voucher_id,ledger_account_id,supplier_id,debit_amount,credit_amount,transaction_currency,transaction_debit_amount,transaction_credit_amount,base_debit_amount,base_credit_amount,historical_exchange_rate,rate_convention,narration) values(13,:pid,4745,null,21286,0,'USD',21286,0,21286,0,1,'IDENTITY','CAAU5989692 purchase clearing'),(13,:pid,null,82,0,21286,'USD',0,21286,0,21286,1,'IDENTITY','HMD • INV-011995');
update purchase_orders set voucher_id=:pid where id=1072 and company_id=13 and container_id=779 and voucher_id is null;
set constraints all immediate;
do $$
begin
if exists(table opening except table totals) or exists(table totals except table opening) or not exists(select from purchase_orders p join vouchers v on p.voucher_id=v.id where p.id=1072 and v.voucher_number='PU-13-CAAU5989692') or not exists(select from vouchers where id=21472 and voucher_type='Sales') then raise exception 'guard'; end if;
end $$;
commit;
\endif
begin read only;set local app.company_scope_maintenance='on';
select 'RV',id,voucher_type,total_amount from vouchers where company_id=13 and (id in(21472,20696) or voucher_number='PU-13-CAAU5989692');
select 'RN',count(*),count(reversal_of_voucher_id) from vouchers where company_id=13;
rollback;
FIX
exec npm start
