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
select 'JC1',t.state,count(*),count(distinct t.physical_container_id),sum(p.items_total),count(*) filter(where c.company_id=17) from intercompany_trades t join containers c on c.id=t.physical_container_id left join purchase_orders p on p.id=t.original_supplier_po_id where t.source_company_id=13 and t.destination_company_id=17 group by 2;
select 'JC2',v.voucher_type,v.source_module,v.voucher_date::date,e.debit_amount,e.credit_amount,left(v.description,115) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=13 and e.supplier_id=82 and not v.optional and v.deleted_at is null order by v.voucher_date;
select 'JC3',count(distinct v.id),count(*) filter(where v.supplier_id=28),count(*) filter(where e.company_id is null),count(*) filter(where v.reversal_of_voucher_id is not null) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.company_id=17 and e.supplier_id=28 and v.deleted_at is null and not v.optional;
select 'JC4',c.status,count(distinct c.id),count(p.id),sum(p.items_total),sum(p.items_total+p.freight+p.other_charges) from containers c join purchase_orders p on p.container_id=c.id where p.company_id=13 and p.supplier_id=82 and c.deleted_at is null group by 2;
select 'JC5',count(*) from purchase_orders p join containers c on p.container_id=c.id where p.company_id=13 and p.supplier_id=82 and c.container_number in(select container_number from containers where company_id=17 and supplier_id=28);
select 'JC6',table_name,string_agg(column_name,',') from information_schema.columns where table_schema='public' and table_name in ('customer_balances','factory_ledger_customer_movements','customer_dispatch_batches','ic_effective_containers') group by 2;
select 'JC7',v.id,left(v.description,110),e.debit_amount,e.credit_amount from vouchers v join voucher_entries e on v.id=e.voucher_id where v.company_id=17 and e.supplier_id=84 and not v.optional and v.deleted_at is null and v.voucher_type='Journal';
select 'JC8',v.id,left(v.description,110),e.debit_amount,e.credit_amount from vouchers v join voucher_entries e on v.id=e.voucher_id where v.company_id=13 and e.ledger_account_id=4896 and not v.optional and v.deleted_at is null and v.voucher_type='Journal';
select 'JC9',count(*) from factory_invoice_document_snapshots s join customer_orders o on o.id=s.order_id where o.company_id=12 and o.customer_id=41;
select 'JC10',t.relname, x.tgname from pg_trigger x join pg_class t on t.oid=x.tgrelid where not x.tgisinternal and t.relname in ('voucher_entries','vouchers','containers','purchase_orders','customer_orders');
ROLLBACK;
AUDIT
exec npm start
