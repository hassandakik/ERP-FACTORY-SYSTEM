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
cat > angola-check.ts <<'CHECK'
import {db} from "./server/db";
import {sql} from "drizzle-orm";
import {syncAngola} from "./server/routes/containers/syncAngola";
(async()=>{try{await db.transaction(async tx=>{
await tx.execute(sql.raw("set local app.company_scope_maintenance='on'"));
for(const cost of ["21296.00","21276.00","21286.00"]){
await syncAngola(tx,{session:{}} as any,24584,cost);
await tx.execute(sql.raw("set constraints all immediate"));
const r=await tx.execute(sql.raw("select v.id,v.total_amount,sum(e.debit_amount-e.credit_amount) gap,sum(e.debit_amount-e.credit_amount) filter(where e.customer_id=58 or e.supplier_id=82) delta,s.total_amount bill from vouchers v join voucher_entries e on e.voucher_id=v.id cross join container_sales s where s.container_id=779 and v.id in (24584,24585) group by v.id,s.total_amount order by v.id"));
console.log("RTEST"+JSON.stringify(r.rows));
await tx.execute(sql.raw("set constraints all deferred"));
} throw Error("rollback-test");});}catch(e:any){console.log("RRESULT",e.cause?.message||e.message?.slice(0,220));}process.exit(0)})();
CHECK
timeout 25 ./node_modules/.bin/tsx angola-check.ts || echo RFAIL
rm -f angola-check.ts
exec npm start
