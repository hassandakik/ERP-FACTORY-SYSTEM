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
begin read only; set local app.company_scope_maintenance='on';with matched as (
      SELECT v.id FROM vouchers v
      WHERE v.id = ANY(ARRAY(select voucher_id from voucher_entries where supplier_id=82)::int[]) AND v.company_id = ANY(ARRAY[13]::int[])
        AND v.voucher_type='Journal' AND NOT v.optional AND v.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM purchase_orders p WHERE p.voucher_id=v.id)
        AND coalesce(v.description,'') !~* '(original po|po adjustment|purchase order|extra charge|freight|surcharge|fumigation|documentation|clearance|po charge|container cost|container adjustment|linked partial return|supplier balance centralization|container charge|offload charge|freight adjustment|reconciliation|supplier return)'
        AND (EXISTS (
          SELECT 1 FROM voucher_entries x
          LEFT JOIN ledger_accounts l ON l.id=x.ledger_account_id AND l.company_id=v.company_id
          WHERE x.voucher_id=v.id AND x.company_id=v.company_id
          AND (x.bank_account_id IS NOT NULL OR lower(l.account_type) IN ('cash','bank','cash in hand','bank account')
            OR lower(l.sub_type) IN ('cash','bank','cash in hand','bank account'))
          AND EXISTS (SELECT 1 FROM voucher_entries s WHERE s.voucher_id=v.id AND s.supplier_id=82
            AND ((s.debit_amount>0 AND x.credit_amount>0) OR (s.credit_amount>0 AND x.debit_amount>0))))
          OR coalesce(v.description,'') ~* '(^|[^a-z])(payment|receipt|paid to|received from|cash paid|cash received)([^a-z]|$)')
    ) select 'RM',count(*) from matched;
select 'RB',sum(credit_amount-debit_amount)-4999.99,sum(debit_amount) filter(where v.voucher_type in('Payment','Receipt')) from vouchers v join voucher_entries e on v.id=e.voucher_id where e.supplier_id=82 and e.company_id=13 and not v.optional and v.deleted_at is null;rollback;
FIX
exec npm start
