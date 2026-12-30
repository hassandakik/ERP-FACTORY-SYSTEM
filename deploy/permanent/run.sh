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

do $$
begin
if not exists(select from purchase_orders where id=1072 and voucher_id is null and company_id=13 and container_id=779 and supplier_id=82 and items_total=17445)
or not exists(select from container_sales where company_id=13 and container_id=779 and customer_id=58 and voucher_id=21472 and total_amount=21286 and commission=0)
or not exists(select from voucher_entries where voucher_id=21472 and customer_id=58 and debit_amount=21286)
then raise exception 'source changed';end if;
end $$;
insert into vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount,description,optional,source_module,currency,supplier_id) values(13,'PU-13-CAAU5989692','Purchase','2026-11-26',21286,'HMD · CAAU5989692 · PO INV-011995 · supplier amount already posted in JV-13-2026-000020',false,'ERP','USD',82) returning id as pid \gset
insert into vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount,description,optional,source_module,currency) values(13,'SA-13-CAAU5989692','Sales','2026-11-26',21286,'CAAU5989692 · ANGOLA NEW 2025 · INV-011995 · previously billed in JV-13-2026-000167',false,'ERP','USD') returning id as sid \gset
insert into voucher_entries(company_id,voucher_id,ledger_account_id,debit_amount,credit_amount,transaction_currency,transaction_debit_amount,transaction_credit_amount,base_debit_amount,base_credit_amount,historical_exchange_rate,rate_convention,narration)
select 13,v,l,d,c,'USD',d,c,d,c,1,'IDENTITY',n from (values(:pid,4725,21286,0,'CAAU5989692 purchase cost'),(:pid,4745,0,21286,'HMD already credited in supplier migration'),(:sid,4745,21286,0,'Angola already debited in statement handover'),(:sid,4725,0,21286,'CAAU5989692 cost passed through to Angola')) a(v,l,d,c,n);
update purchase_orders set voucher_id=:pid where id=1072 and company_id=13;
update container_sales set voucher_id=:sid where container_id=779 and company_id=13;
set constraints all immediate;
do $$
begin
if exists(table opening except table totals) or exists(select * from totals where net<>0 except table opening) or (select count(*) from vouchers where company_id=13)<>2122 or (select count(*) from vouchers where company_id=13 and reversal_of_voucher_id is not null)<>0 then raise exception 'totals';end if;
end $$;
commit;
\endif
begin read only;set local app.company_scope_maintenance='on';
select 'RV',v.id,v.voucher_type,v.total_amount,sum(e.debit_amount),sum(e.credit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.company_id=13 and v.voucher_number in ('PU-13-CAAU5989692','SA-13-CAAU5989692') group by v.id;
select 'RP',p.voucher_id,s.voucher_id,s.total_amount from purchase_orders p join container_sales s on s.container_id=p.container_id where p.id=1072;
select 'RB',sum(debit_amount-credit_amount) filter(where e.customer_id=58 or e.ledger_account_id=4777),sum(credit_amount-debit_amount) filter(where e.supplier_id=82)-4999.99,count(distinct v.reversal_of_voucher_id) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=13 and not v.optional and v.deleted_at is null;
rollback;
FIX
exec npm start
