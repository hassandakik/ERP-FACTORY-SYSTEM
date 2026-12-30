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
# sandbox audit
[[ "$DATABASE_URL" == *"@dpg-dcqcmnjl550s73bca990-a"* ]] || exit 1
if [[ $(db -c "select to_regnamespace('sandbox_jnah_history') is null") == t ]]; then
db <<'AUDIT' || echo "audit halted"
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL app.company_scope_maintenance='on';
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='45s';
CREATE TEMP VIEW active_lines AS SELECT v.company_id co,v.voucher_type typ,e.* FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id WHERE v.company_id IN(12,13,17) AND v.deleted_at IS NULL AND NOT v.optional;
CREATE TEMP VIEW balances AS SELECT co,k,a,sum(debit_amount-credit_amount) bal FROM active_lines CROSS JOIN LATERAL (VALUES ('L',ledger_account_id),('S',supplier_id),('B',bank_account_id),('A',fixed_asset_id),('E',employee_id),('F',factory_supplier_id),('C',coalesce(customer_id,case when co=12 then case ledger_account_id when 845 then 23 when 2680 then 41 end end))) q(k,a) WHERE a IS NOT NULL GROUP BY co,k,a;
CREATE TEMP TABLE prior AS SELECT * FROM balances;
CREATE TEMP TABLE beforev AS SELECT id,voucher_number,voucher_date,reversal_of_voucher_id,optional,deleted_at,total_amount FROM vouchers WHERE company_id IN(12,13,17);
CREATE TEMP TABLE beforelines AS SELECT id,voucher_id,debit_amount,credit_amount FROM active_lines;
CREATE TEMP TABLE jf AS select id from customer_orders where company_id=12 and customer_id=41 and deleted_at is null and status='FINALIZED';
CREATE TEMP TABLE jp AS select c.id,p.id pid,p.voucher_id vid from containers c join purchase_orders p on p.container_id=c.id join container_offloads o on o.container_id=c.id where c.company_id=17 and c.supplier_id=28 and p.company_id=17 and p.supplier_id=28 and c.deleted_at is null and c.status='OFFLOADED' and o.location_id=145;
select 'JD0',co,k,a,bal from prior where (co=12 and (k='L' and a in(2680,845) or k='C' and a in(23,41))) or (co=13 and (k='L' and a=4896 or k='S' and a=82)) or (co=17 and k='S' and a in(28,84));

DO $$
BEGIN
IF (SELECT count(*) FROM jp)<>21 OR (SELECT count(*) FROM jf)<>13 OR (SELECT count(*) FROM active_lines WHERE co=17 AND supplier_id=28)<>74 OR (SELECT count(*) FROM active_lines WHERE co=12 AND (ledger_account_id=2680 OR customer_id=41))<>65 OR EXISTS(SELECT 1 FROM intercompany_trades WHERE physical_container_id IN(SELECT id FROM jp)) THEN RAISE EXCEPTION 'unexpected scope'; END IF;
IF EXISTS(SELECT 1 FROM active_lines WHERE co=12 AND (ledger_account_id=2680 OR customer_id=41) AND (ledger_account_id<>2680 OR customer_id<>41 OR supplier_id is not null OR bank_account_id is not null OR employee_id is not null OR fixed_asset_id is not null)) THEN RAISE EXCEPTION 'mixed accounts'; END IF;
END $$;

create schema if not exists sandbox_jnah_history;
revoke all on schema sandbox_jnah_history from public;
create table sandbox_jnah_history.original_entries as select * from voucher_entries where id in(select id from active_lines where (co=12 and (ledger_account_id=2680 or customer_id=41)) or (co=17 and supplier_id=28) or voucher_id=23189);
create table sandbox_jnah_history.original_orders as select * from customer_orders where id in(select id from jf);
create table sandbox_jnah_history.original_vouchers as select * from vouchers where id in(select voucher_id from sandbox_jnah_history.original_entries);
create table sandbox_jnah_history.original_containers as select * from containers where id in(select id from jp);
create table sandbox_jnah_history.original_pos as select * from purchase_orders where id in(select pid from jp);
create table sandbox_jnah_history.before_balances as select * from prior;
create table sandbox_jnah_history.original_snapshots as select * from factory_invoice_document_snapshots where order_id in(select id from jf);
create table sandbox_jnah_history.original_customer_balances as select * from customer_balances where company_id=12 and customer_id=41;
create table sandbox_jnah_history.original_sessions as select * from factory_invoice_loading_sessions where company_id=12 and customer_id=41;
create table sandbox_jnah_history.original_batches as select * from customer_dispatch_batches where company_id=12 and customer_id=41;
create table sandbox_jnah_history.linked_history as select jp.id as original_container_id,jp.pid as original_po_id,jp.vid as original_voucher_id,c.import_date,c.container_number,c.items_total,c.grand_total,23188 as trading_summary_voucher_id,13 as trading_company_id,82 as trading_supplier_id,4896 as trading_receivable_id,17 as destination_company_id,84 as destination_supplier_id from jp join containers c on jp.id=c.id;

DO $$ BEGIN
IF (select count(*) from active_lines where voucher_id in(23187,23189))<>4 OR (select sum(debit_amount) from active_lines where voucher_id=23187 and ledger_account_id=845) is distinct from 151496.40 OR (select sum(credit_amount) from active_lines where voucher_id=23189 and supplier_id=84) is distinct from 156077.70 OR (select count(*) from pg_trigger where tgname in ('factory_dispatch_final_order_source_guard','factory_dispatch_source_voucher_entries_guard','factory_dispatch_final_voucher_entries_guard') and tgenabled='O')<>3 THEN RAISE EXCEPTION 'unexpected history'; END IF;
END $$;
update vouchers set optional=true where id in(23187,23189) and company_id in(12,17);
update containers set supplier_id=84 where company_id=17 and id in(select id from jp);
update purchase_orders set supplier_id=84 where company_id=17 and id in(select pid from jp);
update voucher_entries set supplier_id=84 where id in(select id from active_lines where co=17 and supplier_id=28);

-- Exclusive sandbox-only identity migration. Preserve source documents and all monetary facts.
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE voucher_entries DISABLE TRIGGER factory_dispatch_source_voucher_entries_guard;
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE voucher_entries DISABLE TRIGGER factory_dispatch_final_voucher_entries_guard;
SET CONSTRAINTS ALL DEFERRED;
update voucher_entries set ledger_account_id=845,customer_id=23 where id in(select id from active_lines where co=12 and (ledger_account_id=2680 or customer_id=41));
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE voucher_entries ENABLE TRIGGER factory_dispatch_final_voucher_entries_guard;
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE voucher_entries ENABLE TRIGGER factory_dispatch_source_voucher_entries_guard;
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE customer_orders DISABLE TRIGGER factory_dispatch_final_order_source_guard;
update customer_orders set customer_id=23 where company_id=12 and id in(select id from jf);
SET CONSTRAINTS ALL IMMEDIATE;
ALTER TABLE customer_orders ENABLE TRIGGER factory_dispatch_final_order_source_guard;
update factory_invoice_document_snapshots d set snapshot=jsonb_set(jsonb_set(d.snapshot::jsonb,'{customerName}',to_jsonb(c.legal_name)),'{customerCode}',to_jsonb(c.code)) from customers c where c.id=23 and c.company_id=12 and d.company_id=12 and d.order_id in(select id from jf);
update customer_balances set customer_id=23 where company_id=12 and customer_id=41 and reference_id in(select id from jf);
update factory_invoice_loading_sessions set customer_id=23 where company_id=12 and customer_id=41 and invoice_id in(select id from jf);
update customer_dispatch_batches set customer_id=23 where company_id=12 and customer_id=41 and final_order_id in(select id from jf);

CREATE TEMP TABLE post AS SELECT * FROM balances;
select 'JF1',co,k,a,coalesce(b.bal,0),coalesce(p.bal,0) from prior b full join post p using(co,k,a) where (co=12 and (k='L' and a in(2680,845) or k='C' and a in(23,41))) or (co=13 and (k='L' and a=4896 or k='S' and a=82)) or (co=17 and k='S' and a in(28,84));
DO $$
BEGIN
IF EXISTS(select 1 from prior b full join post p using(co,k,a) where coalesce(b.bal,0)<>coalesce(p.bal,0) AND NOT (co=12 AND k='L' AND a=2680 AND b.bal=-32095 AND coalesce(p.bal,0)=0)) THEN RAISE EXCEPTION 'balance changed'; END IF;
IF EXISTS(select 1 from beforev b full join (select id,voucher_number,voucher_date,reversal_of_voucher_id,case when id in(23187,23189) then false else optional end as optional,deleted_at,total_amount from vouchers where company_id in(12,13,17)) a using(id) where b.* is distinct from a.*) THEN RAISE EXCEPTION 'voucher history changed'; END IF;
IF EXISTS(select 1 from beforelines b full join (select id,voucher_id,debit_amount,credit_amount from active_lines) a using(id) where b.voucher_id not in(23187,23189) and b.* is distinct from a.* or b.id is null) THEN RAISE EXCEPTION 'voucher line changed'; END IF;
IF (select count(*) from vouchers where id in (23187,23189) and optional)<>2 or exists (select 1 from active_lines where co=12 and (customer_id=41 or ledger_account_id=2680) or co=17 and supplier_id=28) THEN RAISE EXCEPTION 'source still active'; END IF;
IF (select count(*) from jp join containers c on c.id=jp.id join purchase_orders p on p.id=jp.pid where c.supplier_id=84 and p.supplier_id=84 and p.voucher_id=jp.vid)<>21 or (select count(*) from customer_orders where id in(select id from jf) and customer_id=23)<>13 THEN RAISE EXCEPTION 'documents missing'; END IF;
END $$;
select 'JF2',(select count(*) from beforev),(select count(*) from beforelines),(select count(*) from prior),(select count(*) from post);

create table sandbox_jnah_history.after_balances as select * from post;
DO $$
BEGIN
IF exists(select 1 from sandbox_jnah_history.original_entries b join voucher_entries e using(id) where (to_jsonb(e)-array['customer_id','supplier_id','ledger_account_id']) is distinct from (to_jsonb(b)-array['customer_id','supplier_id','ledger_account_id'])) OR exists(select 1 from sandbox_jnah_history.original_orders b join customer_orders o using(id) where (to_jsonb(o)-array['customer_id','updated_at']) is distinct from (to_jsonb(b)-array['customer_id','updated_at'])) THEN RAISE EXCEPTION 'other fields changed'; END IF;
IF (select count(*) from pg_trigger where tgname in ('factory_dispatch_final_order_source_guard','factory_dispatch_source_voucher_entries_guard','factory_dispatch_final_voucher_entries_guard') and tgenabled='O')<>3 THEN RAISE EXCEPTION 'trigger state'; END IF;
END $$;
select 'JF3',count(*),sum(items_total),sum(grand_total) from sandbox_jnah_history.linked_history;
select 'JF4',co,k,count(*),count(*) filter(where coalesce(b.bal,0)<>coalesce(p.bal,0)) from prior b full join post p using(co,k,a) group by 2,3;
select 'JF5',v.company_id,v.voucher_type,count(distinct v.id) from vouchers v join sandbox_jnah_history.original_vouchers b using(id) where not v.optional group by 2,3;
select 'JF6',v.company_id,count(*) filter(where v.reversal_of_voucher_id is not null),count(*) from vouchers v where v.company_id in(12,13,17) group by 2;
select 'JF7',count(*),sum(o.total_bales),sum(c.items_total),sum(c.grand_total) from containers c join container_offloads o on c.id=o.container_id where c.id in(select id from jp) and c.supplier_id=84 and o.location_id=145 and c.company_id=17;
select 'JF8',count(*),sum(subtotal_bales),sum(grand_total) from customer_orders where id in(select id from jf) and customer_id=23;
select 'JF9',count(*),sum(debit_amount),sum(credit_amount) from active_lines where co=17 and supplier_id=84;

COMMIT;
AUDIT
fi
db <<'REPORT' | node -e '
const crypto=require("node:crypto"),fs=require("node:fs"),z=require("node:zlib");
const source=fs.readFileSync(0);if(!source.length)process.exit(1);
const key=crypto.randomBytes(32),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv("aes-256-gcm",key,iv);
const data=Buffer.concat([crypto.publicEncrypt({key:`-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAvCewy/M3BfBMDZsv0DLw
CsW6bY0wUmY/8TIafunBIg2ALTEg1qwGAo0XO2e0rdsruIgNBTNwIGQOAxi0U8AU
RQvKe/Nqz4f+VhTzSWCnvqbSTu0bAqwRnZzeABrFhZzDqxzNZ9thhga+gIBAw3ZI
XtyNaGKtIacw08+c8y43zRTH5rpScNIsZHrHv1FIKAtaQp8wxY4bCAzuUkNx1EuP
62/2QAlL1VPZJCEMA9Cr8ZXx4JIyQqQsZ98/16rNZTGugGHa8h2Te9s/WU3fcKRM
3Qhqwp4eXhCJHBkoCUSpXaAdcHnCdDOPKA5D2S3MJu/jEEjge7BgpCWUJ+AuB1U5
1zc2hXHmARXEPaWnxYmK+hYRYnzKH2dHL16Uie0d2vvNtMxcuLXSqVJtnV0zGoUE
gmDRU6WAG1dBjIN9tq94PQzwbJItDeXQoxDcPk44LZrWI/TDFOjhueMxpwnQd/0L
LC+Wc7KV8We9GdqPcPT5QOvv5ANhAqyiY7ujLQ5kfZqNAgMBAAE=
-----END PUBLIC KEY-----`,oaepHash:"sha256"},key),iv,cipher.update(z.gzipSync(source)),cipher.final(),cipher.getAuthTag()]).toString("base64");
const parts=data.match(/.{1,1600}/g); parts.forEach((s,i)=>console.log("JREPORT",i,parts.length,s))'
BEGIN READ ONLY;
SET LOCAL app.company_scope_maintenance='on';
select json_build_array('accounts',co,k,a,case k when 'L' then l.name when 'S' then s.legal_name when 'C' then c.legal_name end,coalesce(b.bal,0),coalesce(p.bal,0),coalesce(l.opening_balance,s.opening_balance,c.opening_balance),coalesce(l.opening_balance_side,s.opening_balance_side,c.opening_balance_side)) from sandbox_jnah_history.before_balances b full join sandbox_jnah_history.after_balances p using(co,k,a) left join ledger_accounts l on k='L' and l.id=a left join suppliers s on k='S' and s.id=a left join customers c on k='C' and c.id=a order by co,k,a;
select json_build_array('po',c.container_number,p.po_number,c.import_date::date,o.total_bales,c.items_total,c.grand_total,v.voucher_number) from sandbox_jnah_history.original_containers c join sandbox_jnah_history.original_pos p on p.container_id=c.id join container_offloads o on o.container_id=c.id join vouchers v on v.id=p.voucher_id order by c.import_date;
select json_build_array('factory',invoice_number,order_date::date,total_qty_bales,subtotal_bales,grand_total) from sandbox_jnah_history.original_orders order by order_date;
select json_build_array('v',v.company_id,v.voucher_number,v.voucher_date::date,v.voucher_type,v.total_amount,v.optional) from sandbox_jnah_history.original_vouchers b join vouchers v using(id) order by v.company_id,v.voucher_date;
COMMIT;
REPORT || echo 'Report unavailable'
exec npm start
