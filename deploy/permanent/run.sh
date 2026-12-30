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
begin read only; set local app.company_scope_maintenance='on';select 'RI',s.id,s.company_id,s.code,s.name,s.uom,s.deleted_at,s.stock_group_id from stock_items s where s.code in('HMD11126','AS10043') or (s.company_id=13 and s.name~*'HALLOWEEN|DIVING SUIT') limit 18;
select 'RG',id,name from stock_groups where company_id=13;
select 'RP',p.id,p.status,p.freight,p.other_charges,p.surcharge,p.document_charges,p.freight_paid_by,c.id,c.import_date,c.status from purchase_orders p join containers c on c.id=p.container_id where p.company_id=13 and p.supplier_id=82 limit 4;
select 'RD',charge_type,charge_name,amount,ledger_account_id from container_charges where container_id in(select id from containers where company_id=13 and supplier_id=82) limit 10;
select 'RC',e.ledger_account_id,e.customer_id,sum(debit_amount-credit_amount),count(*) from vouchers v join voucher_entries e on e.voucher_id=v.id where e.company_id=13 and not v.optional and v.deleted_at is null and (e.customer_id=58 or e.ledger_account_id=4777) group by 2,3;
select 'RF',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name~'customer_order.*(snapshot|financial)|supplier.*central|account.*migration.*item' group by 2;
select 'RO',count(*),count(distinct (article_code,price_used)),sum(price_used) from customer_order_bales where order_id=206;
select 'RT',id,company_id,container_number from containers where container_number='CAAU5989692';
select 'RA',id,name from ledger_accounts where id in(3409,793,887,4745);rollback;
FIX
exec npm start
