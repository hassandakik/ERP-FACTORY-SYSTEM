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

with e as (select e.* from voucher_entries e join vouchers v on v.id=e.voucher_id where v.deleted_at is null and not v.optional and v.company_id=e.company_id) select 'RC',c.id,legal_name,c.ledger_account_id,opening_balance,opening_balance_side,sum(debit_amount-credit_amount) from customers c left join e on e.customer_id=c.id where c.company_id=12 and (legal_name~*'jnah|hassan dakik' or c.ledger_account_id in(845,2680,4434,1067)) group by c.id;
select 'RS',id,legal_name,ledger_account_id,opening_balance,opening_balance_side from suppliers where id in(28,82,84);
select 'RP',c.company_id,c.supplier_id,s.legal_name,c.status,count(*),sum(c.items_total),sum(c.grand_total) from containers c join suppliers s on s.id=c.supplier_id where c.deleted_at is null and (c.company_id=13 or s.legal_name~*'hmd.*beirut') group by 2,3,4,5 order by 6 desc limit 20;
select 'RV',e.company_id,v.voucher_type,v.source_module,count(*),sum(debit_amount),sum(credit_amount),min(left(v.description,65)) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.deleted_at is null and not v.optional and (e.ledger_account_id=845 or e.supplier_id=82) group by 2,3,4;
select 'RO',c.customer_id,c.status,count(*),sum(c.grand_total),min(c.invoice_number),max(c.invoice_number) from customer_orders c where c.company_id=12 and deleted_at is null group by 2,3 order by 5 desc nulls last limit 12;
select 'RT',p.company_id,p.status,c.status,c.deleted_at is null,count(*),sum(p.items_total),sum(c.grand_total) from purchase_orders p join containers c on c.id=p.container_id where p.supplier_id=82 group by 2,3,4,5;

rollback;
FIX
exec npm start
