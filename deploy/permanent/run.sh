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
begin read only;set local app.company_scope_maintenance='on';
with x as (select c.id cid,c.container_number n,c.company_id co,p.id pid,p.voucher_id vid,o.id oid,o.location_id loc,c.grand_total g from containers c join purchase_orders p on p.container_id=c.id and p.supplier_id=c.supplier_id join container_offloads o on o.container_id=c.id and not o.optional where c.deleted_at is null and c.container_number in('CMAU9572470','FFAU5500906','CAAU5379196','TCNU2814341','GCXU5672736','TGBU9388171','INV8876')) select 'RX',x.*,s.code,p.quantity,p.rate,i.quantity,i.rate,i.value_moved,i.cogs_variance,z.quantity,z.total_value from x join po_line_items p on p.po_id=pid join stock_items s on s.id=p.stock_item_id join container_offload_items i on i.offload_id=oid and i.stock_item_id=s.id left join inventory z on z.location_id=loc and z.stock_item_id=s.id where s.code in('HMD11183','HMD12011','HMD12478','HMD12850');
with x as (select c.id cid,c.container_number n,c.company_id co,p.id pid,p.voucher_id vid,o.id oid,o.location_id loc,c.grand_total g from containers c join purchase_orders p on p.container_id=c.id and p.supplier_id=c.supplier_id join container_offloads o on o.container_id=c.id and not o.optional where c.deleted_at is null and c.container_number in('CMAU9572470','FFAU5500906','CAAU5379196','TCNU2814341','GCXU5672736','TGBU9388171','INV8876')) select 'RV',n,vid,g,v.total_amount,string_agg(concat(e.supplier_id,'/',e.ledger_account_id,'=',e.debit_amount-e.credit_amount),',') from x join vouchers v on v.id=vid join voucher_entries e on e.voucher_id=v.id group by 2,3,4,5;
select 'RL',id,name,account_type from ledger_accounts where company_id=12 and name~*'hassan|jnah|angola|lubumbashi';
select 'RA',v.id,v.voucher_number,v.description,e.ledger_account_id,e.customer_id,e.debit_amount-e.credit_amount from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=12 and (v.id in(18483,10680) or v.description ilike '%angola%' or v.description like '%MRSU5202280%') and v.deleted_at is null and not v.optional limit 24;rollback;
FIX
exec npm start
