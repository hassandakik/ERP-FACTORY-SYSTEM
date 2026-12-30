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
select 'RA',v.voucher_number,left(v.description,65),e.ledger_account_id,e.supplier_id,e.debit_amount-e.credit_amount,left(e.narration,65) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.id=18483 or (v.voucher_number in('JV-1-2026-000097','JV-13-2026-000169','JV-1-2026-000236') and v.deleted_at is null);
select 'RD',c.container_number,c.items_total,c.charges_total,c.grand_total,o.subtotal_bales,o.freight_amount,o.other_charges_total,p.freight,p.document_charges,p.surcharge,p.other_charges from containers c join customer_orders o using(container_number) join purchase_orders p on p.container_id=c.id and p.supplier_id=c.supplier_id where c.deleted_at is null and o.customer_id=23 and o.deleted_at is null and c.container_number in ('GCXU5672736','CMAU9572470','CAAU5379196','TGBU9388171','FFAU5500906','TCNU2814341');
select 'RM',c.container_number,c.status,t.state,t.destination_company_id from containers c join intercompany_trades t on t.physical_container_id=c.id where c.supplier_id=82 and c.deleted_at is null and exists(select from vouchers v where v.description like 'Receive canonical linked container '||c.container_number||' into ERP stock' and v.deleted_at is null and not v.optional);
select 'RX',o.id,o.invoice_number,o.destination,o.container_number,o.grand_total from customer_orders o where grand_total=21286;
rollback;
FIX
exec npm start
