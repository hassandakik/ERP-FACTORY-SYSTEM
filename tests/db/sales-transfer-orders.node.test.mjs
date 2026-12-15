import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import pg from "pg";
import { appendSalesTransferTx, readSalesTransferTx } from "../../server/services/sales-transfer/orderHistory.mjs";

const fixture = readFileSync(new URL("./fixtures/sales-transfer-orders.sql", import.meta.url), "utf8");

test("sales transfer persistence on a disposable migrated database", async t => {
  const connectionString = process.env.SALES_TRANSFER_TEST_URL;
  assert.match(connectionString ?? "", /^postgres(?:ql)?:\/\/[^/]+\/sales_transfer_test\w*$/);
  const tx = new pg.Client({ connectionString });
  await tx.connect();
  t.after(async () => {
    await tx.query("ROLLBACK");
    await tx.end();
  });
  await t.test("refuses autocommit before posting", async () => {
    await assert.rejects(() => appendSalesTransferTx(tx, {
      action: "confirm", orderId: randomUUID(), expectedVersion: 1, goodsValue: "5", lines: [], charges: [],
    }, { authorize: () => true, post: assert.fail }), /open transaction/);
  });
  await tx.query(fixture);
  const line = { location_id: 901, stock_item_id: 901, properties_item_id: 902,
    destination_item_id: 903, quantity: "2", average_rate: "25", relieved_value: "50" };
  const draft = {
    orderId: randomUUID(), route: { source: 901, properties: 902, destination: 903, number: "KOL-1", currency: "USD" },
    lines: [line, { ...line, location_id: 904 }], charges: [], supplierId: 901, goodsValue: "100.00",
    actorId: "kol-test", action: "save", requestKey: "draft", expectedVersion: 0,
    effectiveDate: "2026-12-15", basis: "periodic", reason: "Order test",
  };
  const confirm = { ...draft, action: "confirm", requestKey: "confirm", expectedVersion: 1 };
  const resale = { ...draft, action: "resell", requestKey: "resell", expectedVersion: 2 };
  const receive = { ...draft, action: "receive", requestKey: "receive", expectedVersion: 3 };
  const docs = {
    confirm: [{ stage: "source", voucher_id: 901 }, { stage: "properties", po_id: 902 }],
    resell: [{ stage: "destination", po_id: 903 }, { stage: "destination", trade_id: 901 }],
    receive: [{ stage: "destination", receipt_id: 901 }, { stage: "destination", movement_id: 901 }],
    revise: [], reverse: [{ stage: "source", voucher_id: 902 }],
  };
  const run = (cmd, links = docs[cmd.action]) =>
    appendSalesTransferTx(tx, cmd, { authorize: () => true, post: () => links });
  const refuse = async (fn, pattern) => {
    await tx.query("SAVEPOINT negative_case");
    await assert.rejects(fn, pattern);
    await tx.query("ROLLBACK TO negative_case");
    await tx.query("RELEASE negative_case");
  };
  const query = async sql => (await tx.query(sql)).rows;
  const check = async () => tx.query("SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED");

  await t.test("permission check, drafts, retry identity and stale writes", async () => {
    await refuse(() => appendSalesTransferTx(tx, draft, { authorize: () => false }), /denied/);
    assert.deepEqual(await run(draft), { state: "draft", version: 1, replayed: false });
    assert.equal((await run(draft)).replayed, true);
    await refuse(() => run({ ...draft, reason: "different" }), /Conflicting/);
    await refuse(() => run({ ...draft, requestKey: "stale" }), /Stale/);
    await refuse(() => run({ ...draft, orderId: randomUUID() }), /sales_transfer_number/);
    await check();
  });
  await t.test("a second writer cannot post while the first owns the order", async () => {
    const other = new pg.Client({ connectionString });
    await other.connect();
    try {
      await other.query("BEGIN; SET LOCAL lock_timeout='150ms'");
      await assert.rejects(() => appendSalesTransferTx(other, confirm,
        { authorize: () => true, post: assert.fail }), { code: "55P03" });
    } finally {
      await other.query("ROLLBACK");
      await other.end();
    }
  });
  await t.test("a failed link rolls back the posting callback too", async () => {
    await tx.query("CREATE TEMP TABLE posting_probe(id integer)");
    await refuse(() => appendSalesTransferTx(tx, confirm, {
      authorize: () => true,
      post: async client => {
        await client.query("INSERT INTO posting_probe VALUES(1)");
        return [];
      },
    }), /Missing or premature/);
    assert.deepEqual(await query("SELECT * FROM posting_probe"), []);
  });
  await t.test("two locations with the same product, one supplier and exact totals", async () => {
    await refuse(() => run({ ...confirm, goodsValue: "100.001" }), /exact decimal/);
    await refuse(() => run({ ...confirm, supplierId: 902 }), /Supplier outside/);
    await refuse(() => run({ ...confirm, goodsValue: "99.99" }), /value mismatch/);
    await refuse(() => run({ ...confirm, lines: [line, line] }), /sales_transfer_lines_pkey/);
    await refuse(() => run({ ...confirm, lines: [{ ...line, quantity: "-1" }] }), /quantity/);
    for (const bad of [{ location_id: 903 }, { stock_item_id: 903 }, { properties_item_id: 901 }]) {
      await refuse(() => run({ ...confirm, lines: [line, { ...line, location_id: 904, ...bad }] }), /out-of-scope/);
    }
    const charge = { stage: "source", charge_id: randomUUID(), account_id: 902, amount: "5", narration: "Freight" };
    await refuse(() => run({ ...confirm, charges: [charge] }), /Invalid charge/);
    await refuse(() => run({ ...confirm, charges: [{ ...charge, stage: "properties" }] }), /Invalid charge/);
  });
  await t.test("no early resale, missing links, foreign vouchers or extra POs", async () => {
    await refuse(() => run({ ...resale, expectedVersion: 1 }), /transition/);
    await refuse(() => run(confirm, []), /Missing or premature/);
    await refuse(() => run(confirm, [{ stage: "source", voucher_id: 903 }, docs.confirm[1]]), /document link/);
    await refuse(() => run(confirm, [...docs.confirm, { stage: "properties", po_id: 903 }]), /one_po/);
    assert.deepEqual(await query("SELECT * FROM sales_transfer_links"), []);
    assert.equal((await run(confirm)).state, "properties_otw");
    const replay = await appendSalesTransferTx(tx, confirm, { authorize: () => true, post: assert.fail });
    assert.equal(replay.replayed, true);
    await check();
  });
  await t.test("manual resale, duplicate delivery, offload and immutable revision trail", async () => {
    await refuse(() => run(resale, [docs.resell[0]]), /Missing or premature/);
    await refuse(() => run({ ...resale, lines: [{ ...line, quantity: "1" }, draft.lines[1]] }), /Revise existing/);
    assert.equal((await run(resale)).state, "destination_otw");
    await refuse(() => run({ ...resale, requestKey: "excel" }), /Stale/);
    await refuse(() => run(receive, []), /Missing or premature/);
    assert.equal((await run(receive)).state, "received");
    const revision = { ...draft, action: "revise", expectedVersion: 4, requestKey: "adjust",
      charges: [{ charge_id: randomUUID(), stage: "destination", account_id: 903, amount: "5", narration: "Local" }] };
    assert.equal((await run(revision)).state, "received");
    const reverse = { ...revision, action: "reverse", expectedVersion: 5, requestKey: "undo" };
    assert.equal((await run(reverse)).state, "reversed");
    await refuse(() => run({ ...revision, expectedVersion: 6, requestKey: "late" }), /transition/);
    await refuse(() => tx.query("DELETE FROM sales_transfer_links"), /immutable/);
    await refuse(() => tx.query("UPDATE sales_transfer_revisions SET reason='rewrite'"), /immutable/);
    await refuse(() => tx.query("INSERT INTO sales_transfer_lines SELECT * FROM sales_transfer_lines LIMIT 1"), /sealed/);
    assert.equal((await query("SELECT * FROM sales_transfer_revisions")).length, 6);
    assert.equal((await query("SELECT * FROM sales_transfer_links WHERE po_id IS NOT NULL")).length, 2);
    await check();
  });
  await t.test("historical reads preserve precision and exclude future links", async () => {
    const earlier = await readSalesTransferTx(tx, 901, draft.orderId, 2);
    assert.equal(earlier.links.length, 2);
    assert.equal(earlier.lines[0].relieved_value, "50.00");
    assert.equal(earlier.revision.goods_value, "100.00");
    const latest = await readSalesTransferTx(tx, 901, draft.orderId);
    assert.equal(latest.revision.state, "reversed");
    assert.equal(latest.charges[0].amount, "5.00");
    assert.equal(latest.links.length, 7);
    assert.equal(await readSalesTransferTx(tx, 903, draft.orderId), null);
  });
  await t.test("entire-location restriction, rollback and a second independent order", async () => {
    const second = { ...draft, orderId: randomUUID(), route: { ...draft.route, number: "KOL-2", entireLocationId: 901 } };
    await refuse(() => run(second), /out-of-scope/);
    assert.equal((await query("SELECT * FROM sales_transfer_orders")).length, 1);
    await run({ ...second, lines: [{ ...line, quantity: "4", relieved_value: "100" }] });
    await refuse(() => run({ ...confirm, orderId: second.orderId, route: second.route }), /duplicate key/);
    await check();
  });
  await t.test("forced row security hides headers and details outside authorized scope", async () => {
    await tx.query(`CREATE ROLE kol_audit_reader NOLOGIN;
      GRANT SELECT ON sales_transfer_orders,sales_transfer_lines,sales_transfer_revisions,
        sales_transfer_charges,sales_transfer_links TO kol_audit_reader;
      SET LOCAL ROLE kol_audit_reader;
      SET LOCAL app.authorized_company_ids='';
      SET LOCAL app.current_company_id='903'`);
    for (const table of ["orders","lines","revisions","charges","links"]) {
      assert.equal((await query("SELECT * FROM sales_transfer_" + table)).length, 0);
    }
    await tx.query("SET LOCAL app.current_company_id='901'");
    assert.equal((await query("SELECT * FROM sales_transfer_orders")).length, 2);
    await tx.query("RESET ROLE");
  });
});
