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
begin read only;
set local app.company_scope_maintenance='on';
with x as (select * from containers where deleted_at is null and supplier_id in(27,82,84)) select 'RS',count(*),count(distinct container_number),sum(grand_total),sum(items_total),sum(charges_total),sum(grand_total) filter(where status='OFFLOADED') from x;
with x as (select * from containers where deleted_at is null and supplier_id in(27,82,84)) select 'RP',x.company_id,p.supplier_id,p.status,count(*),sum(x.grand_total),sum(p.items_total),sum(p.freight),sum(p.other_charges),sum(p.discount),sum(p.fumigation),sum(p.surcharge),sum(p.document_charges) from x left join purchase_orders p on p.container_id=x.id group by 2,3,4;
with x as (select * from containers where deleted_at is null and supplier_id in(27,82,84)) select 'RO',x.company_id,count(*),sum(o.total_charges),sum(o.total_bales) from x join container_offloads o on o.container_id=x.id where not o.optional group by 2;
select 'RT',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name like '%intercompany%trade%' group by 2;
select 'RA',v.voucher_number,v.description,e.debit_amount,e.credit_amount from vouchers v join voucher_entries e on v.id=e.voucher_id where e.ledger_account_id=845 and e.customer_id is null and v.deleted_at is null and not v.optional;
select 'RJ',sum(amount) from sandbox_jnah_history.container_settlement;
select 'RD',p.supplier_id,c.company_id,c.supplier_id,c.status,count(*),sum(c.grand_total) from purchase_orders p join containers c on c.id=p.container_id where p.supplier_id in(27,82,84) and c.deleted_at is null group by 2,3,4,5;
rollback;
FIX
exec npm start
