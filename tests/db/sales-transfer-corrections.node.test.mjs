// Run against a newly migrated, empty PostgreSQL database. This suite commits synthetic data.
import { tracking } from "../../server/services/sales-transfer/tracking.ts";
import test from "node:test";
import pg from "pg";
import { readFileSync } from "node:fs";
import { runWithCompanyRequestRuntimeContext } from "../../server/services/security/companyRequestRuntimeContext.ts";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { correctOrder } from "../../server/services/sales-transfer/correctOrder.ts";
import { saveDraft } from "../../server/services/sales-transfer/saveDraft.ts";
import { confirmSalesTransfer } from "../../server/services/sales-transfer/confirmOrder.ts";
import { resale } from "../../server/services/sales-transfer/resale.ts";

test("sales transfer corrections", async (t) => {
  const url = process.env.SALES_TRANSFER_TEST_URL;
  assert.match(url ?? "", /^postgres(?:ql)?:\/\/[^/]+\/sales_transfer_test_corrections\w+$/);
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  t.after(() => db.end());
  assert.equal((await db.query("SELECT FROM companies LIMIT 1")).rowCount, 0);
  const seed = readFileSync(new URL("./fixtures/sales-transfer-orders.sql", import.meta.url), "utf8");
  await db.query(
    seed.split("INSERT INTO vouchers")[0].replace(/\(901,901,'SOLD_STOCK'.*?\),/, "") +
      "INSERT INTO intercompany_relationship_policies" +
      seed.split("INSERT INTO intercompany_relationship_policies")[1].split("INSERT INTO intercompany_trades")[0] +
      `INSERT INTO ledger_accounts(id,company_id,code,name,account_type) VALUES(910,901,'ONE','Driver','Transporter Agent'),(911,902,'TWO','Port','Accounts Payable');
 INSERT INTO inventory(company_id,location_id,stock_item_id,quantity,total_value,average_rate) VALUES (901,901,901,3,10,3.3333333);
 INSERT INTO user_company_roles(company_id,user_id,role) VALUES (901,'kol-test','Admin'),(902,'kol-test','Owner');COMMIT;`,
  );
  const scope = {
    source: 901,
    costs: true,
    companies: [901, 902, 903],
    locationId: null,
    privileged: true,
    userId: "kol-test",
    canExport: true,
  };
  const exporter = { companyId: 902, userId: scope.userId, companies: scope.companies, canExport: true };
  const draft = {
    source: 901,
    properties: 902,
    destination: 903,
    supplier: 901,
    version: 0,
    note: "Test",
    entire: null,
    date: (await db.query("SELECT current_date::text AS day")).rows[0].day,
    lines: [{ locationId: 901, itemId: 901, quantity: "2", available: "3.000", value: "10.00" }],
  };
  const admin = { ...scope, canReview: true };
  const rows = async (q, p = []) => (await db.query(q, p)).rows;
  await db.query("INSERT INTO user_company_roles(company_id,user_id,role) VALUES(903,'kol-test','Admin')");
  const create = async () => {
    const id = randomUUID();
    await db.query(
      "UPDATE inventory SET quantity=3,total_value=10,average_rate=3.3333333 WHERE location_id=901 AND stock_item_id=901",
    );
    await db.query("BEGIN");
    await saveDraft(db, scope, { ...draft, id, requestKey: randomUUID(), lines: [draft.lines[0]] });
    await db.query("COMMIT");
    const charge = { id: randomUUID(), accountId: 910, note: "Driver", type: "Freight", amount: "4.00" };
    await confirmSalesTransfer(
      db,
      scope,
      { orderId: id, expectedVersion: 1, requestKey: randomUUID(), reason: "Confirm", charges: [charge] },
      902,
    );
    return {
      source: 901,
      orderId: id,
      requestKey: randomUUID(),
      version: 2,
      mode: "replace",
      date: draft.date,
      reason: "Correct item quantity",
      evidence: "Verified no receipt",
      confirmGoodsNotReceived: true,
      confirmNoRealCashReversal: true,
    };
  };
  const stock = async () =>
    rows("SELECT quantity,total_value FROM inventory WHERE location_id=901 AND stock_item_id=901");
  await t.test(
    "replace restores exact quantity and cost, keeps the sealed history and creates only one editable draft",
    async () => {
      const input = await create();
      await assert.rejects(correctOrder(db, { ...admin, companies: [901, 902] }, input), /accessible/);
      await assert.rejects(correctOrder(db, admin, { ...input, version: 1 }), /accessible/);
      const result = await correctOrder(db, admin, input);
      assert.equal(result.replacementId, input.requestKey);
      assert.deepEqual(await stock(), [{ quantity: "3.000", total_value: "10.00" }]);
      assert.equal((await correctOrder(db, admin, input)).replayed, true);
      await assert.rejects(correctOrder(db, admin, { ...input, requestKey: randomUUID() }), /Stale/);
      assert.equal(
        (await rows("SELECT FROM sales_transfer_revisions WHERE order_id=$1 AND state='draft'", [result.replacementId]))
          .length,
        1,
      );
      assert.deepEqual(
        (
          await rows("SELECT state FROM sales_transfer_revisions WHERE order_id=$1 ORDER BY version", [input.orderId])
        ).map((r) => r.state),
        ["draft", "properties_otw", "reversed"],
      );
    },
  );
  await t.test(
    "resold transfers reverse the trade and purchase, including separate payees, before returning inventory",
    async () => {
      const input = await create();
      const item = (await resale(db, exporter)).orders.find((o) => o.id === input.orderId);
      await resale(db, exporter, {
        orderId: item.id,
        companyId: 902,
        version: item.version,
        review: item.review,
        requestKey: randomUUID(),
        charges: [{ id: randomUUID(), accountId: 911, note: "Port", type: "Freight", amount: "2.00" }],
      });
      const reverse = { ...input, version: 3, mode: "reverse" };
      const run = () =>
        runWithCompanyRequestRuntimeContext(
          {
            userId: "kol-test",
            companyId: 901,
            role: "Admin",
            method: "POST",
            path: "/api/stock-transfers/sales-drafts/correct",
            developerBypass: false,
          },
          () => correctOrder(db, admin, reverse),
        );
      await db.query("UPDATE user_company_roles SET role='Admin' WHERE company_id=902");
      await assert.rejects(run(), /Properties owner/);
      await db.query("UPDATE user_company_roles SET role='Owner' WHERE company_id=902");
      await db.query(`CREATE FUNCTION fail_return() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN RAISE EXCEPTION 'late reversal failure'; END $$;
 CREATE TRIGGER stop_return BEFORE INSERT ON sales_transfer_revisions FOR EACH ROW EXECUTE FUNCTION fail_return()`);
      const before = await stock();
      const count = (await rows("SELECT FROM vouchers")).length;
      await assert.rejects(run(), /late reversal failure/);
      assert.deepEqual(await stock(), before);
      assert.equal((await rows("SELECT FROM vouchers")).length, count);
      assert.ok((await resale(db, exporter)).files.some((f) => f.orderId === input.orderId));
      await db.query("DROP TRIGGER stop_return ON sales_transfer_revisions");
      const history = (access = admin) => tracking(db, access, input.orderId, 0);
      await assert.rejects(history({ ...admin, costs: false }), /review access/);
      await assert.rejects(history({ ...admin, locationId: 901 }), /review access/);
      assert.deepEqual((await history({ ...admin, companies: [901, 902] })).orders, []);
      const [pending] = (await history()).orders;
      assert.equal(pending.status, "Destination OTW");
      assert.ok(pending.firstPo && pending.secondPo);
      const result = await run();
      const [closed] = (await history()).orders;
      assert.equal(closed.status, "Reversed");
      assert.equal(closed.revisions[0].action, "reverse");
      assert.deepEqual(closed.revisions.slice(1), pending.revisions);
      assert.equal(result.state, "reversed");
      assert.equal((await correctOrder(db, admin, reverse)).replayed, true);
      assert.deepEqual(await stock(), [{ quantity: "3.000", total_value: "10.00" }]);
      assert.equal(
        (
          await rows(
            "SELECT FROM intercompany_trades t JOIN sales_transfer_links l ON l.trade_id=t.id WHERE l.order_id=$1 AND t.state='canceled'",
            [input.orderId],
          )
        ).length,
        1,
      );
      assert.deepEqual(
        await rows(
          `SELECT e.ledger_account_id,e.supplier_id FROM sales_transfer_links l JOIN voucher_entries e ON e.voucher_id=l.voucher_id
 WHERE l.order_id=$1 GROUP BY 1,2 HAVING sum(e.debit_amount)<>sum(e.credit_amount)`,
          [input.orderId],
        ),
        [],
      );
      assert.ok(!(await resale(db, exporter)).files.some((f) => f.orderId === input.orderId));
    },
  );
});
