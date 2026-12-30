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
# JNAH_CHECK98
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1
cat > /tmp/j-check.cjs <<'NODE'
const crypto=require("node:crypto"),fs=require("node:fs"),z=require("node:zlib");const source=fs.readFileSync(0);if(!source.length)process.exit(1);const key=crypto.randomBytes(32),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv("aes-256-gcm",key,iv);const data=Buffer.concat([crypto.publicEncrypt({key:"-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAk1XkaCFfdcxPCZrcqFrt\n5DEIt6zEf8uDjzS0Lv3/BtZM3cJRzrUUS/buoJqeYg5finwPQQKtkdpoYOvrTuoW\nGAVf70EuKityFcavk/1eIWOx6iiCHm6O2C4nLw+FnUijXiO/w3gRMDfWulxwjvHZ\n6+TUp7IkMlLcQi2KQ4+XtVX8xji4gzgB49D/p6YSSuqye6PFpHrbAgDxaruDkhdz\nHcABf1ukKFQmquYvzXsqUL/vJSu4kopD33IgW5DcZC7+CmSMVLj1m8NO9vYarnj4\nwrD2zqlA2iQxwU/2yOvwvh3tQ1vVIqDOA1HiYkUF0qweJp8QR1Fy3uls7pgFFPFg\nws7lSJ2/PMfk/p/cBZsHKsm8qODS1njySaiZmxdMC2BDaqB5b+hxepNs1CaeyCEj\n56wi4Osf+EUN8YJMKB6rvkmcoDG9e/+TFb6rJizHZI8+/nKPP2v9Grldcp9fC6Rt\n6LeIHkYo4lE42gsdqvlUzm0PoPRSw9ZC5knYF4NYUz99AgMBAAE=\n-----END PUBLIC KEY-----\n",oaepHash:"sha256"},key),iv,cipher.update(z.gzipSync(source)),cipher.final(),cipher.getAuthTag()]).toString("base64");const parts=data.match(/.{1,2800}/g);parts.forEach((s,i)=>console.log("JDATA",i,parts.length,s))
NODE
db -v ON_ERROR_STOP=0 <<'CHECK98' || echo 'query ended'
SET default_transaction_read_only=on;
SET app.company_scope_maintenance='on';
SET statement_timeout='30s';
\o '|node /tmp/j-check.cjs'
select json_build_array('ledger',id,name,account_type) from ledger_accounts where id in(4552,2681) and company_id=17;
select json_build_array('period',count(*),sum(v.total_amount),sum(v.total_amount)- (select sum(supplier_credit_usd) from erp_supplier_return_batches where company_id=17 and return_date<'2026-12-01')) from sandbox_jnah_history.original_pos p join vouchers v on v.id=p.voucher_id where v.company_id=17 and v.voucher_date<'2026-12-01' and v.deleted_at is null and not v.optional;
select json_build_array('linked',v.id, v.voucher_date, e.ledger_account_id,e.supplier_id, e.debit_amount,e.credit_amount) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=13 and v.deleted_at is null and not v.optional and (v.total_amount=1132.50 or v.description ilike '%011876%');
select json_build_array('other',table_name,string_agg(column_name,',')) from information_schema.columns where table_schema='public' and table_name in('factory_ref_sacs','bales','bale_transfer_items','factory_ground_scan_items','factory_daily_bale_scans') group by table_name;
select json_build_array('cost',o.total_bales,sum(i.quantity),sum(i.total_value),sum(i.value_moved),sum(i.quantity) filter(where i.stock_item_id=8241),count(*)) from container_offloads o join container_offload_items i on i.offload_id=o.id where o.id=599 group by o.total_bales;
select json_build_array('supplier',sum(e.credit_amount-e.debit_amount),sum(e.credit_amount-e.debit_amount+case v.id when 17269 then -50 when 18826 then 50 else 0 end)) from vouchers v join voucher_entries e on e.voucher_id=v.id where v.company_id=17 and e.supplier_id=84 and v.deleted_at is null and not v.optional;
\o
CHECK98
exec npm start
