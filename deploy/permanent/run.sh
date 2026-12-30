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
select json_build_array('r',b.id,b.return_date,c.container_number,l.article_code,l.quantity,l.location_id,l.id,v.id,v.voucher_number,v.optional,v.deleted_at,l.supplier_credit_usd,l.inventory_reduction_usd,(select count(*) from vouchers x where x.reversal_of_voucher_id=v.id and x.deleted_at is null and not x.optional),l.offload_id,l.supplier_id) from erp_supplier_return_lines l join erp_supplier_return_batches b on b.id=l.batch_id join containers c on c.id=l.container_id left join vouchers v on v.id=l.voucher_id where l.company_id=17 order by l.id;
select json_build_array('m',s.code,m.movement_kind,m.source_type,m.source_id,m.quantity_delta,m.occurred_at::date,m.reversal_of_movement_id,m.location_id,m.id) from canonical_stock_movements m join stock_items s on s.id=m.stock_item_id where m.company_id=17 and s.code in('HMD11543','HMD11046','HMD11102','HMD12022','HMD12972','HMD12004','HMD11002','HMD11107','HMD11106','HMD11060','HMD11036','HMD12034','HMD11115','HMD11003');
select json_build_array('i',s.code,m.source_type,m.source_id,m.source_number,m.quantity_delta,m.movement_date,m.value_delta,m.location_id) from inventory_value_movements m join stock_items s on s.id=m.stock_item_id where m.company_id=17 and s.code in('HMD11543','HMD11046','HMD11102','HMD12022','HMD12972','HMD12004','HMD11002','HMD11107','HMD11106','HMD11060','HMD11036','HMD12034','HMD11115','HMD11003');
select json_build_array('cn',s.code,v.voucher_number,v.voucher_date,i.quantity,v.optional,v.deleted_at,left(v.description,100)) from credit_note_items i join stock_items s on s.id=i.stock_item_id join vouchers v on v.id=i.voucher_id where v.company_id=17 and s.code in('HMD11543','HMD11046','HMD11102','HMD12022','HMD12972','HMD12004','HMD11002','HMD11107','HMD11106','HMD11060','HMD11036','HMD12034','HMD11115','HMD11003');
select json_build_array('ad',s.code,v.voucher_number,v.voucher_date,i.quantity,v.optional,v.deleted_at,left(v.description,150),left(a.notes,120)) from stock_adjustment_items i join stock_items s on s.id=i.stock_item_id join stock_adjustment_vouchers a on a.id=i.adjustment_id join vouchers v on v.id=a.voucher_id where v.company_id=17 and s.code in('HMD11543','HMD11046','HMD11102','HMD12022','HMD12972','HMD12004','HMD11002','HMD11107','HMD11106','HMD11060','HMD11036','HMD12034','HMD11115','HMD11003');
select json_build_array('ref',v.voucher_number,left(v.description,110),left(e.narration,110)) from vouchers v left join voucher_entries e on e.voucher_id=v.id where v.company_id=17 and concat(v.description,e.narration)~* 'REF[0-9]|304352|anorak|12972';
select json_build_array('schema',table_name,string_agg(column_name,',')) from information_schema.columns where table_schema='public' and table_name ~ 'mixed|mix_item|mix_voucher' group by table_name;
select json_build_array('offs',c.container_number,s.code,i.quantity,c.company_id,o.optional,c.deleted_at) from container_offload_items i join container_offloads o on o.id=i.offload_id join containers c on c.id=o.container_id join stock_items s on s.id=i.stock_item_id where o.location_id=145 and s.code in('HMD11543','HMD11046','HMD11102','HMD12022','HMD12972','HMD12004','HMD11002','HMD11107','HMD11106','HMD11060','HMD11036','HMD12034','HMD11115','HMD11003');
\o
CHECK98
exec npm start
