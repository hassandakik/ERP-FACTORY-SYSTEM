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
select 'RX',v.company_id,v.id,v.voucher_number,v.voucher_date,e.employee_id,e.ledger_account_id,l.name,e.supplier_id,e.customer_id,e.debit_amount,e.credit_amount,left(e.narration,50) from vouchers v join voucher_entries e on v.id=e.voucher_id left join ledger_accounts l on l.id=e.ledger_account_id where not v.optional and v.deleted_at is null and (v.id in(14565,14566,23305,23307,23304,23306,14380,14382,14379,14384) or v.total_amount=78487 or v.description~*'TCKU.?6418262|SUDU.?6913161') order by v.id;
select 'RP',c.company_id,c.id,c.container_number,c.status,c.supplier_id,c.grand_total,c.deleted_at,cs.id,cs.total_amount from containers c left join container_sales cs on cs.container_id=c.id where c.container_number~*'6418262|6913161';
select 'RT',v.voucher_date,sum(e.credit_amount-e.debit_amount),122358.99+sum(sum(e.credit_amount-e.debit_amount))over(order by v.voucher_date) from vouchers v join voucher_entries e on v.id=e.voucher_id where e.employee_id=95 and v.deleted_at is null and not optional group by 2 order by 2 desc limit 10;
select 'RL',id,company_id,active,deleted_at,is_hidden from ledger_accounts where id in(4530,3191);
select 'RB',order_id,count(*),sum(price_used),sum(weight) from customer_order_bales where order_id in(150,166) group by 2;
rollback;
FIX
exec npm start
