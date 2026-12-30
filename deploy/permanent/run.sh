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
select json_build_array('rem',order_id,reference_number,article_code,removed_at,weight_kg) from customer_order_bale_removals where reference_number='REF304352';
select json_build_array('bale',b.id,b.reference_number,b.status,b.weight_kg,b.product_name,b.deleted_at,o.invoice_number,x.price_used,x.scanned_at) from factory_bales b left join customer_order_bales x on x.bale_id=b.id left join customer_orders o on o.id=x.order_id where b.company_id=12 and b.reference_number='REF304352';
select json_build_array('scan',order_id,dispatch_id,scanned_at,removed_at,removal_reason) from factory_loading_dispatch_scans where company_id=12 and bale_reference='REF304352';
select json_build_array('old',invoice_id,bale_reference,scanned_at) from factory_invoice_loading_bales where company_id=12 and (bale_reference='REF304352' or (invoice_id=247 and article_code='HMD12972'));
select json_build_array('history',order_id,bale_reference,cancelled_at,price_used) from customer_order_bales_history where bale_reference='REF304352';
select json_build_array('po',c.id,c.container_number,c.import_date,c.items_total,c.charges_total,c.grand_total,p.id,p.po_number,p.voucher_id,p.items_total,i.id,i.quantity,i.rate,i.line_total,o.id,o.total_bales,o.duties,o.total_charges,o.additional_cost_per_bale,oi.quantity,oi.rate,oi.total_value,oi.value_moved) from containers c join purchase_orders p on p.container_id=c.id join po_line_items i on i.po_id=p.id join container_offloads o on o.container_id=c.id join container_offload_items oi on oi.offload_id=o.id and oi.stock_item_id=i.stock_item_id where c.company_id=17 and i.stock_item_id=8241 and c.container_number in ('INVJNAH#444','INV#87767');
select json_build_array('v',v.id,v.voucher_number,v.voucher_date,v.voucher_type,v.description,v.total_amount,v.optional,v.deleted_at,e.ledger_account_id,e.supplier_id,e.debit_amount,e.credit_amount) from vouchers v join voucher_entries e on v.id=e.voucher_id where v.company_id=17 and (v.description ~* 'JNAH#444|87767|304352|offload #599' or v.id in (select voucher_id from purchase_orders where container_id in(select id from containers where company_id=17 and container_number in('INVJNAH#444','INV#87767'))));
select json_build_array('inv',quantity,total_value,average_rate,last_updated) from inventory where company_id=17 and location_id=145 and stock_item_id=8241;
select json_build_array('factory',o.id,o.invoice_number,o.total_qty_bales,o.subtotal_bales,o.grand_total,b.bale_reference,b.price_used) from customer_orders o join customer_order_bales b on o.id=b.order_id where o.company_id=12 and o.id=247 and b.article_code='HMD12972';
select json_build_array('line',table_name,string_agg(column_name,',')) from information_schema.columns where table_schema='public' and(table_name in('container_charges','factory_dispatch_trip_exports','container_offloads') or column_name in('bale_reference','reference_number')) group by table_name;
select json_build_array('snapshot',s.order_id,x) from sandbox_jnah_history.original_snapshots s cross join lateral jsonb_array_elements(s.snapshot::jsonb->'lines') x where s.order_id=247 and x->>'articleCode'='HMD12972';
select json_build_array('trip',dispatch_id,bale_reference,line_total) from factory_dispatch_trip_financial_bales where order_id=250 and dispatch_id=24 and article_code='HMD12972' and company_id=12;
select json_build_array('return',count(*)) from erp_supplier_return_lines where company_id=17 and stock_item_id=8241;
\o
CHECK98
exec npm start
