// Local-only PostgreSQL rehearsal. Run with @electric-sql/pglite installed.
// Run once with no arguments for supplier freight, then again with --parent.
// Loads the affected table columns and trigger functions from the schema manifest.
// Uses a new in-memory engine and synthetic values only. No connection URL.
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8");
const db = new PGlite();
const exec = async (sql) => {
  try {
    await db.exec(sql);
  } catch (e) {
    throw new Error([e.message, e.where, e.detail].filter(Boolean).join(" "), { cause: e });
  }
};
const scalar = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0])[0];
const tables =
  "intercompany_trades intercompany_import_batch_containers intercompany_import_batches intercompany_trade_revisions intercompany_relationship_policies intercompany_destination_receipts intercompany_audit_events vouchers voucher_entries containers purchase_orders erp_management_period_events gl_inventory_cutovers properties_supplier_aliases account_statement_handovers ledger_accounts intercompany_trade_source_pos po_line_items container_charges intercompany_trade_line_links stock_items".split(
    " "
  );
const functions =
  "erp_management_locked_through erp_assert_management_date_open erp_assert_management_document_row ic_edit_scope_matches ic_phase5_exact_cancel_journal properties_historical_journal_ok properties_historical_signed_pair_ok properties_historical_trade_origin properties_freight_statement_handover_ok properties_freight_handover_v1_ok properties_freight_handover_ok properties_historical_cost_chain_ok erp_company_scope_maintenance_enabled erp_current_company_id erp_authorized_company_ids erp_company_scope_matches intercompany_block_legacy_po_change properties_guard_historical_revision erp_management_document_guard erp_management_container_guard properties_historical_article_pair_ok properties_historical_article_revision_ok".split(
    " "
  );
const catalog = read("migrations/manifest/schema.tsv")
  .trimEnd()
  .split("\n")
  .map((line) => line.split("\t"));
// Only the checked-in manifest supplies SQL types and function bodies.
const columns = [];
for (const table of tables) {
  const fields = catalog
    .filter(([k, n]) => k === "column" && n.startsWith("public." + table + "."))
    .map(([, n, v]) => [n.split(".")[2], JSON.parse(v).type]);
  assert.ok(fields.length);
  columns.push(
    await scalar(
      `select format('CREATE TABLE %I (%s);', $1::text,
    string_agg(format('%I %s', field->>0, field->>1), ',' order by ord))
    from jsonb_array_elements($2::jsonb) with ordinality as cols(field,ord)`,
      [table, JSON.stringify(fields)]
    )
  );
}
const definitions = functions.map(
  (name) => JSON.parse(catalog.find(([k, n]) => k === "function" && n.startsWith("public." + name + "("))[2]).def + ";"
);
await exec(columns.join("\n") + definitions.join("\n"));
await exec(
  "CREATE TRIGGER purchase_orders_management_period_guard BEFORE INSERT OR DELETE OR UPDATE ON purchase_orders FOR EACH ROW EXECUTE FUNCTION erp_management_document_guard()"
);
await exec(read("migrations/0085_lubumbashi_locked_freight.sql"));
for (const [kind, name, details] of catalog) {
  if (
    kind === "trigger" &&
    [
      "public.purchase_orders.purchase_orders_management_period_guard",
      "public.purchase_orders.purchase_orders_management_freight_commit",
    ].includes(name)
  ) {
    const definition = await scalar(`select pg_get_triggerdef(oid,false) from pg_trigger where tgname=$1`, [
      name.split(".")[2],
    ]);
    assert.equal(definition, JSON.parse(details).def);
  }
  if (kind === "function" && name === "public.erp_management_lubumbashi_freight_guard()")
    assert.equal(
      await scalar("select pg_get_functiondef('public.erp_management_lubumbashi_freight_guard()'::regprocedure)"),
      JSON.parse(details).def
    );
}
await exec(`
select set_config('app.current_company_id','1',false);
select set_config('app.authorized_company_ids','1,13',false);
insert into intercompany_trades(id,relationship_id,source_company_id,destination_company_id,physical_container_id,original_supplier_po_id,destination_po_id,state,version) values(1,1,13,1,20,21,22,'active',1);
insert into intercompany_import_batch_containers(trade_id,batch_id,confirmed_landed_cost) values(1,1,110);
insert into intercompany_import_batches(id,origin_kind) values(1,'historical-po');
insert into intercompany_relationship_policies(id,source_company_id,destination_company_id,source_purchase_account_id,source_receivable_account_id,source_sales_account_id,source_cost_account_id,destination_git_account_id,destination_supplier_id)
 values(1,13,1,31,32,33,34,35,36);
insert into properties_supplier_aliases(source_supplier_id,target_supplier_id,properties_company_id,history_digest) values(40,41,13,'test-only');
insert into containers(id,company_id,import_date,items_total,charges_total,grand_total) values(20,13,'2026-12-01',100,10,110);
insert into vouchers(id,company_id,voucher_type,voucher_date,currency,optional,total_amount) values(1,1,'Purchase','2026-12-01','USD',false,110);
insert into voucher_entries(voucher_id,company_id,ledger_account_id,supplier_id,debit_amount,credit_amount) values (1,1,37,null,110,0),(1,1,null,36,0,110);
insert into intercompany_audit_events(id,event_key,event_type,source_company_id,source_reference,payload) values
(1,'properties-historical-otw:v1:20','properties-historical-otw-converted',13,'1','{"manifest":{"version":"historical-po-source-manifest-v2","accountingPolicy":{"sourcePurchaseAccountId":31,"sourceReceivableAccountId":32,"sourceSalesAccountId":33,"sourceCostAccountId":34,"destinationGitAccountId":35,"destinationSupplierId":36},"confirmedLandedCost":110,"destinationPurchaseVoucherId":1,"periodicEvidence":{"mode":"legacy-periodic","purchaseAccountId":37},"originalPo":{"supplierId":40,"companyId":1,"itemsTotal":100,"freightPaidBy":"supplier","freight":10},"supplierHistoryDigest":"test-only"}}');
`);
// Seed historical POs before the synthetic lock is active.
await exec(`
insert into purchase_orders(id,company_id,container_id,voucher_id,supplier_id,status,items_total,freight,charges_edited)
values (21,13,20,null,41,'Open',100,10,true),(22,1,20,1,36,'Open',100,10,true);
insert into erp_management_period_events(company_id,revision,locked_through) values (1,1,'2026-12-08');
create trigger intercompany_legacy_po_guard before insert or delete or update on purchase_orders for each row execute function intercompany_block_legacy_po_change();
create trigger properties_historical_revision_guard before insert or delete or update on intercompany_trade_revisions for each row execute function properties_guard_historical_revision();
create trigger containers_management_period_guard before insert or delete or update on containers for each row execute function erp_management_container_guard();
create trigger intercompany_trade_revisions_management_period_guard before insert or delete or update on intercompany_trade_revisions for each row execute function erp_management_document_guard();
`);
assert.equal(await scalar("select properties_historical_cost_chain_ok(1,null,110)"), true);
const parent = process.argv.includes("--parent");
if (parent)
  await exec(`
  update intercompany_audit_events set payload=jsonb_set(jsonb_set(payload,'{manifest,originalPo,freightPaidBy}','"parent"'),'{manifest,periodicEvidence,freightAccountId}','61') where id=1;
  insert into ledger_accounts(id,company_id,active,account_type,opening_balance) values (61,1,false,'Liability',0),(62,13,true,'Liability',0);
  insert into account_statement_handovers(id,source_company_id,destination_company_id,original_account_id,successor_account_id,review_digest,handover_date) values(1,1,13,61,62,'test','2026-12-02');
  insert into intercompany_audit_events(id,event_key,event_type,source_company_id,source_reference,payload) values
  (2,'properties-freight-handover:v1:13:61','properties-historical-freight-account-handover',13,'61','{"version":2,"statementHandoverId":1,"originalVoucherOwnershipPreserved":true,"formerParentId":1,"propertiesId":13,"originalAccountId":61,"successorAccountId":62,"tradeIds":[1],"reviewDigest":"test","effectiveDate":"2026-12-02"}');
`);
const snapshot = () =>
  scalar(`select jsonb_build_array((select jsonb_agg(p order by id) from purchase_orders p),
 (select jsonb_agg(v order by id) from vouchers v),(select jsonb_agg(e) from voucher_entries e),
 (select jsonb_agg(r order by id) from intercompany_trade_revisions r),
 (select jsonb_agg(t) from intercompany_trades t),(select jsonb_agg(c) from containers c),
 (select jsonb_agg(b) from intercompany_import_batch_containers b),(select jsonb_agg(a order by id) from intercompany_audit_events a))`);
const charges = (freight) => ({
  freight,
  surcharge: 0,
  discount: 0,
  fumigation: 0,
  documentCharges: 0,
  otherCharges: 0,
});
async function post(version, old, amount, scenario = "ok") {
  const delta = amount - old,
    a = Math.abs(delta),
    day = scenario === "backdate" ? "2026-12-08" : "2026-12-09",
    id = version * 10;
  const adj = {
    version: 2,
    before: charges(old),
    after: charges(amount),
    goodsDelta: 0,
    chargeDelta: delta,
    totalDelta: delta,
    freightDelta: parent ? delta : 0,
    supplierDelta: parent ? 0 : delta,
    ...(parent ? { freightAccountId: 62, originalFreightAccountId: 61, freightHandoverEventId: 2 } : {}),
  };
  const evidence = {
    historicalAdjustment: true,
    requestFingerprint: "a".repeat(64),
    supplierAdjustmentReference: "TEST-" + id,
    documentEvidence: "synthetic freight",
    costAdjustment: adj,
  };
  if (scenario === "mismatch") adj.after.freight++;
  await exec("begin");
  await db.query(
    `insert into intercompany_trade_revisions(id,trade_id,initiating_company_id,revision_number,state,kind,amount_before,amount_after,evidence,posting_date)
 values($1,1,13,$2,'posting','line_edit',$3,$4,$5,$6)`,
    [id, version, 100 + old, 100 + amount, JSON.stringify(evidence), day]
  );
  await db.query("select set_config('erp.ic_edit_revision',$1,true)", [String(id)]);
  await db.query("update purchase_orders set freight=$1 where id=21", [amount]);
  if (scenario === "goods")
    await db.query("update purchase_orders set freight=$1,items_total=101 where id=22", [amount]);
  else await db.query("update purchase_orders set freight=$1 where id=22", [amount]);
  await db.query("update containers set charges_total=$1,grand_total=$2 where id=20", [amount, 100 + amount]);
  await db.query("update intercompany_import_batch_containers set confirmed_landed_cost=$1", [100 + amount]);
  if (scenario === "unfinished") return exec("commit");
  const ids = [id + 1, id + 2, id + 3, id + 4];
  for (const [index, pairs] of [
    [[31, parent ? 62 : -41]],
    [[32, 33]],
    [
      [34, 31],
      [33, 34],
    ],
    [[37, -36]],
  ].entries()) {
    const vid = ids[index],
      company = index === 3 ? 1 : 13;
    await db.query(
      "insert into vouchers(id,company_id,voucher_type,voucher_date,currency,optional,total_amount) values($1,$2,'Journal',$3,'USD',false,$4)",
      [vid, company, day, a * pairs.length]
    );
    for (const pair of pairs) {
      if (delta < 0) pair.reverse();
      for (const [side, target] of pair.entries()) {
        if (scenario === "missing leg" && index === 3 && side === 1) continue;
        await db.query(
          "insert into voucher_entries(voucher_id,company_id,ledger_account_id,supplier_id,debit_amount,credit_amount) values($1,$2,$3,$4,$5,$6)",
          [vid, company, target > 0 ? target : null, target < 0 ? -target : null, side ? 0 : a, side ? a : 0]
        );
      }
    }
  }
  await db.query("update intercompany_trades set version=$1", [version]);
  await db.query("update intercompany_trade_revisions set state='completed',posted_voucher_ids=$1 where id=$2", [
    ids,
    id,
  ]);
  await exec("select set_config('erp.ic_edit_revision','',true)");
  await db.query(
    `insert into intercompany_audit_events(id,event_key,event_type,source_company_id,payload) values
 ($1,$2,'linked-intercompany-cost-revision',13,$3)`,
    [id, "ic-trade-revision:" + id, JSON.stringify({ ...evidence, voucherIds: ids })]
  );
  await exec("commit");
}
for (const [scenario, pattern] of [
  ["backdate", /matching open-period/],
  ["goods", /ACCOUNTING_PERIOD_CLOSED/],
  ["mismatch", /matching open-period/],
  ["unfinished", /matching open-period/],
  ["missing leg", /did not reconcile/],
]) {
  const before = await snapshot();
  await assert.rejects(post(2, 10, 15, scenario), pattern);
  await exec("rollback");
  assert.deepEqual(await snapshot(), before, scenario);
  console.log("rollback", scenario);
}
await assert.rejects(exec("update purchase_orders set freight=15 where id=22"), /synchronized/);
for (const [version, old, amount] of [
  [2, 10, 15],
  [3, 15, 8],
]) {
  await post(version, old, amount);
  assert.equal(await scalar("select properties_historical_cost_chain_ok(1,null,$1)", [100 + amount]), true);
  for (const [day, expected] of [
    ["2026-12-08", 110],
    ["2026-12-09", 100 + amount],
  ]) {
    const otw = await scalar(
      `select (110+coalesce(sum(amount_after-amount_before),0))::int from intercompany_trade_revisions where state='completed' and posting_date<=$1`,
      [day]
    );
    const supplier = await scalar(
      `select sum(e.credit_amount-e.debit_amount)::int from voucher_entries e join vouchers v on e.voucher_id=v.id where e.supplier_id=36 and v.voucher_date<=$1`,
      [day]
    );
    assert.equal(otw, expected);
    assert.equal(supplier, expected);
  }
  console.log(parent ? "parent" : "supplier", version, "ok");
}
await db.close();
