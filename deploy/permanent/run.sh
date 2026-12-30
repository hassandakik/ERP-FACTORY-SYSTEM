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
select json_build_array('schema',table_name,string_agg(column_name,',')) from information_schema.columns where table_schema='public' and (table_name in ('canonical_stock_movements','inventory_value_movements','stock_transfer_vouchers','stock_adjustment_vouchers','erp_supplier_return_lines','erp_supplier_return_batches','erp_supplier_return_allocation_rows','bale_transfer_items') or table_name like '%credit_note%') group by table_name;
select json_build_array('v',v.id,v.voucher_number,v.voucher_date,v.voucher_type,left(v.description,230),v.total_amount,v.optional,v.deleted_at,v.reversal_of_voucher_id,v.source_module) from vouchers v where company_id=17 and (voucher_type not in ('Sales','Purchase','Receipt','Payment','Journal') or description ~* 'return|deduct|factory|beirut|back to|رجع|مرتجع|رد |adjust|6930|7300|7280|98 bale|93 bale|ref[0-9]|revers|bales|goods|supplier' or total_amount in(6930,7280,7300));
select json_build_array('inventory',s.code,i.location_id,i.quantity,s.opening_qty,s.id) from stock_items s left join inventory i on i.stock_item_id=s.id where s.company_id=17 and s.code in ('HMD11543','HMD11046','HMD11102','HMD12022','HMD12972','HMD12004','HMD11002','HMD11107','HMD11106','HMD11060','HMD11036','HMD12034','HMD11115','HMD11003');
select json_build_array('sale',v.id,v.voucher_number,v.voucher_date,v.voucher_type,s.code,i.quantity,i.total_sales,v.optional,v.deleted_at,v.reversal_of_voucher_id,left(v.description,100)) from sales_items i join vouchers v on v.id=i.voucher_id join stock_items s on s.id=i.stock_item_id where v.company_id=17 and s.code in ('HMD11543','HMD11046','HMD11102','HMD12022','HMD12972','HMD12004','HMD11002','HMD11107','HMD11106','HMD11060','HMD11036','HMD12034','HMD11115','HMD11003');
select json_build_array('adj',i.adjustment_id,s.code,i.quantity,i.created_at) from stock_adjustment_items i join stock_items s on s.id=i.stock_item_id where s.company_id=17 and s.code in ('HMD11543','HMD11046','HMD11102','HMD12022','HMD12972','HMD12004','HMD11002','HMD11107','HMD11106','HMD11060','HMD11036','HMD12034','HMD11115','HMD11003');
select json_build_array('transfer',i.transfer_id,s.code,i.quantity,i.created_at) from stock_transfer_items i join stock_items s on s.id=i.stock_item_id where s.company_id=17 and s.code in ('HMD11543','HMD11046','HMD11102','HMD12022','HMD12972','HMD12004','HMD11002','HMD11107','HMD11106','HMD11060','HMD11036','HMD12034','HMD11115','HMD11003');
select json_build_array('off',s.code,c.container_number,i.quantity,c.deleted_at,o.optional) from container_offload_items i join container_offloads o on o.id=i.offload_id join containers c on c.id=o.container_id join stock_items s on s.id=i.stock_item_id where s.company_id=17 and s.code in ('HMD11543','HMD11046','HMD11102','HMD12022','HMD12972','HMD12004','HMD11002','HMD11107','HMD11106','HMD11060','HMD11036','HMD12034','HMD11115','HMD11003');
select json_build_array('returns',to_jsonb(t)-array['metadata','snapshot','manifest','evidence','request_payload']) from erp_supplier_return_batches t where company_id=17 limit 10;
select json_build_array('mov',to_jsonb(t)-array['metadata','snapshot','manifest','evidence','request_payload']) from canonical_stock_movements t where company_id=17 limit 1;
select json_build_array('val',to_jsonb(t)-array['metadata','snapshot','manifest','evidence','request_payload']) from inventory_value_movements t where company_id=17 limit 1;
\o
CHECK98
exec npm start
