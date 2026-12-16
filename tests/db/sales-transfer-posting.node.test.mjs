import { pool } from "../../server/db.ts";
import { correctOrder } from "../../server/services/sales-transfer/correctOrder.ts";
import { receiveLinkedTrade } from "../../server/services/intercompany/receipt.ts";
import { tracking } from "../../server/services/sales-transfer/tracking.ts";
import { deliveryWorkbook } from "../../server/services/sales-transfer/delivery.ts";
import { runWithCompanyRequestRuntimeContext } from "../../server/services/security/companyRequestRuntimeContext.ts";
import { parsePoImportSheetRows } from "../../server/routes/import/poImportExcelParser.ts";
import { resale, downloadResale } from "../../server/services/sales-transfer/resale.ts";
// Use a new disposable migrated PostgreSQL database for each run. This test commits synthetic postings.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import ExcelJS from "exceljs";
import {
  computeBalancesFromEntries,
  computeStats,
  writeSheet,
  writeSummarySheet,
} from "../../server/routes/net-profit-excel-sheets/netProfitExcelSheets.ts";
import { quote } from "../../shared/salesTransferDraft.ts";
import { sql } from "drizzle-orm";
import { saveDraft } from "../../server/services/sales-transfer/saveDraft.ts";
import { confirmSalesTransfer } from "../../server/services/sales-transfer/confirmOrder.ts";

test("atomic periodic source posting and OTW boundary", async (t) => {
  const connectionString = process.env.SALES_TRANSFER_TEST_URL;
  assert.match(connectionString ?? "", /^postgres(?:ql)?:\/\/[^/]+\/sales_transfer_test_posting\w+$/);
  assert.equal(process.env.DATABASE_URL, connectionString, "Use the same disposable database for linked receipts");
  t.after(() => pool.end());
  const db = new pg.Client({ connectionString });
  await db.connect();
  t.after(() => db.end());
  const rows = async (text, values = []) => (await db.query(text, values)).rows;
  assert.equal((await rows("SELECT FROM companies LIMIT 1")).length, 0);
  const fixture = readFileSync(new URL("./fixtures/sales-transfer-orders.sql", import.meta.url), "utf8");
  await db.query(
    fixture.split("INSERT INTO ledger_accounts")[0] +
      `
    INSERT INTO user_company_roles(company_id,user_id,role) VALUES (901,'kol-test','Owner');
    INSERT INTO inventory(company_id,location_id,stock_item_id,quantity,total_value,average_rate)
    VALUES (901,901,901,3,10,3.3333333),(901,904,901,2,80,40);
  `,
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
  const draft = {
    source: 901,
    id: randomUUID(),
    properties: 902,
    destination: 903,
    version: 0,
    supplier: 901,
    date: (await rows("SELECT current_date::text AS day"))[0].day,
    note: "Order",
    requestKey: randomUUID(),
    entire: null,
    lines: [
      { locationId: 901, itemId: 901, quantity: "2", available: "3.000", value: "10.00" },
      { locationId: 904, itemId: 901, quantity: "2", available: "2.000", value: "80.00" },
    ],
  };
  await saveDraft(db, scope, draft);
  await db.query("COMMIT");
  const approval = { orderId: draft.id, expectedVersion: 1, requestKey: randomUUID(), reason: "Confirm test" };
  const items = new Map([[901, 902]]);
  const handoff = {
    items,
    createOtw: async (tx) => {
      await tx.execute(sql`INSERT INTO containers(id,company_id,container_number,supplier_id,import_date,status)
      VALUES(902,902,'PHASE4',902,current_date,'OTW')`);
      await tx.execute(sql`INSERT INTO purchase_orders(id,company_id,container_id,po_number,supplier_id,items_total)
      VALUES(902,902,902,'PHASE4',902,86.67)`);
      await tx.execute(sql`INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total)
      VALUES (902,902,'Mix',1,3.33,3.33),(902,902,'Mix',1,3.34,3.34),(902,902,'Mix',2,40,80)`);
      return 902;
    },
  };
  const confirm = (properties = handoff, input = approval) => confirmSalesTransfer(db, scope, input, properties);
  async function unchanged() {
    assert.deepEqual(
      (await rows("SELECT total_value FROM inventory ORDER BY location_id")).map((r) => r.total_value),
      ["10.00", "80.00"],
    );
    for (const table of [
      "vouchers",
      "canonical_stock_movements",
      "sales_transfer_links",
      "purchase_orders",
      "ledger_accounts",
    ])
      assert.equal((await rows("SELECT FROM " + table)).length, 0, table);
  }
  await t.test("live role check and required item mapping", async () => {
    await db.query("UPDATE user_company_roles SET role='Normal User' WHERE user_id='kol-test'");
    await assert.rejects(confirm(), /owner or admin/);
    await db.query("UPDATE user_company_roles SET role='Admin' WHERE user_id='kol-test'");
    await assert.rejects(confirm({ ...handoff, items: new Map() }), /mapping/);
    await unchanged();
  });
  await t.test("whole-location approval rejects newly arrived items", async () => {
    const id = randomUUID();
    await db.query("BEGIN");
    await saveDraft(db, scope, {
      ...draft,
      id,
      requestKey: randomUUID(),
      entire: 904,
      lines: [{ ...draft.lines[1], quantity: "2.000" }],
    });
    await db.query("COMMIT");
    await db.query(`INSERT INTO stock_items(id,company_id,code,name,uom) VALUES (905,901,'NEW','New','bale');
      INSERT INTO inventory(company_id,location_id,stock_item_id,quantity,total_value,average_rate)
      VALUES (901,904,905,1,10,10)`);
    await assert.rejects(
      confirm(handoff, { ...approval, orderId: id, requestKey: randomUUID() }),
      /Additional positive stock/,
    );
    await db.query("DELETE FROM inventory WHERE stock_item_id=905");
    await unchanged();
  });
  await t.test("price and stock changes invalidate the approved snapshot", async () => {
    await db.query("UPDATE inventory SET total_value=81 WHERE location_id=904");
    await assert.rejects(confirm(), /average cost changed/);
    await db.query("UPDATE inventory SET total_value=80 WHERE location_id=904");
    await unchanged();
  });
  await t.test("perpetual cutover, supplier retirement and account conflicts block posting", async () => {
    await db.query(
      "INSERT INTO gl_inventory_cutovers(company_id,effective_from,opening_plan) VALUES (901,current_date,'{}')",
    );
    await assert.rejects(confirm(), /perpetual|cut.over/i);
    await db.query("DELETE FROM gl_inventory_cutovers WHERE company_id=901");
    await db.query("UPDATE suppliers SET active=false WHERE id=901");
    await assert.rejects(confirm(), /supplier is unavailable/);
    await db.query("UPDATE suppliers SET active=true WHERE id=901");
    await db.query(
      "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES(901,'SOLD_STOCK','Other','Asset')",
    );
    await assert.rejects(confirm(), /Direct Expense/);
    await db.query("DELETE FROM ledger_accounts WHERE company_id=901 AND code='SOLD_STOCK'");
    await unchanged();
  });
  await t.test("stored average retained when it reproduces the balance", () => {
    const stock = { available: "3.000", value: "10.00", storedRate: "3.3320000", blocked: false };
    assert.equal(quote(stock, "1").amount, "3.34");
    assert.equal(quote({ ...stock, storedRate: "3.00" }, "1").amount, "3.33");
    assert.equal(quote(stock, "3").amount, "10.00");
  });
  await t.test("posting is reversed in full on a missing or mismatched OTW result", async () => {
    await assert.rejects(
      confirm({
        items,
        createOtw: async () => {
          throw new Error("OTW failure");
        },
      }),
      /OTW failure/,
    );
    await unchanged();
    await assert.rejects(
      confirm({
        items,
        createOtw: async (tx) => {
          const id = await handoff.createOtw(tx);
          await tx.execute(sql`UPDATE po_line_items SET quantity=9 WHERE po_id=902`);
          return id;
        },
      }),
      /does not reconcile/,
    );
    await unchanged();
  });
  await t.test("one balanced voucher with exact source relief, no second local receipt", async () => {
    await assert.rejects(confirm(902), /Properties owner/);
    await db.query("INSERT INTO user_company_roles(company_id,user_id,role) VALUES (902,'kol-test','Owner')");
    await assert.rejects(confirm(901), /active supplier/);
    await db.query("UPDATE stock_items SET uom='piece' WHERE id=902");
    await assert.rejects(confirm(902), /alias and unit/);
    await db.query("UPDATE stock_items SET uom='bale' WHERE id=902");
    await unchanged();
    const result = await confirm(902);
    assert.deepEqual(
      await rows(
        `SELECT p.supplier_id,p.status,c.status AS shipment,c.grand_total,p.native_line_count
    FROM purchase_orders p JOIN containers c ON c.id=p.container_id WHERE p.id=$1`,
        [result.poId],
      ),
      [{ supplier_id: 902, status: "Open", shipment: "OTW", grand_total: "86.67", native_line_count: 3 }],
    );
    assert.equal((await rows("SELECT FROM po_line_items WHERE round(quantity*rate,2)<>line_total")).length, 0);
    assert.equal((await rows("SELECT FROM intercompany_trades")).length, 0);
    assert.equal((await confirm(902)).poId, result.poId);
    assert.equal(result.state, "properties_otw");
    assert.equal(result.replayed, false);
    assert.deepEqual(await rows("SELECT location_id,quantity,total_value FROM inventory ORDER BY location_id"), [
      { location_id: 901, quantity: "1.000", total_value: "3.33" },
      { location_id: 904, quantity: "0.000", total_value: "0.00" },
    ]);
    assert.deepEqual(await rows("SELECT company_id,voucher_type,total_amount FROM vouchers"), [
      { company_id: 901, voucher_type: "Journal", total_amount: "86.67" },
    ]);
    assert.deepEqual(
      await rows(`SELECT supplier_id,a.code,a.sub_type,debit_amount,credit_amount
      FROM voucher_entries e LEFT JOIN ledger_accounts a ON a.id=e.ledger_account_id ORDER BY debit_amount DESC`),
      [
        { supplier_id: 901, code: null, sub_type: null, debit_amount: "86.67", credit_amount: "0.00" },
        {
          supplier_id: null,
          code: "SOLD_STOCK",
          sub_type: "Direct Expense",
          debit_amount: "0.00",
          credit_amount: "86.67",
        },
      ],
    );
    assert.equal(
      (await rows("SELECT FROM canonical_stock_movements WHERE quantity_delta=-2 AND company_id=901")).length,
      2,
    );
    assert.equal((await rows("SELECT FROM sales_transfer_links")).length, 4);
    assert.equal((await confirm({ items, createOtw: assert.fail })).replayed, true);
    await assert.rejects(confirm(handoff, { ...approval, requestKey: randomUUID() }), /Stale/);
    assert.equal((await rows("SELECT FROM vouchers")).length, 1);
  });
  await t.test("linked voucher has zero periodic and monthly profit in the exported workbook", async () => {
    const accounts = await rows(
      `SELECT id,code,name,account_type AS "accountType",sub_type AS "subType" FROM ledger_accounts`,
    );
    const entries = await rows(`SELECT e.ledger_account_id AS "ledgerAccountId",e.debit_amount AS "debitAmount",
      e.credit_amount AS "creditAmount",l.stage='source' AS "salesTransfer" FROM voucher_entries e
      JOIN sales_transfer_links l ON l.voucher_id=e.voucher_id`);
    const ctx = { companyName: "Fixture", companyAccounts: accounts, importChargesIds: new Set() };
    const balances = computeBalancesFromEntries(entries);
    const month = computeStats(ctx, balances, 0, 0, 0, true, entries);
    const total = computeStats(ctx, balances, 0, 90, 3.33);
    assert.equal(month.salesTransferRelief, 86.67);
    assert.equal(month.netProfit, 0);
    assert.equal(total.netProfit, 0);
    const book = new ExcelJS.Workbook();
    writeSummarySheet(
      ctx,
      book.addWorksheet("Summary"),
      [month, computeStats(ctx, new Map(), 0, 0, 0, true)],
      total,
      ["First", "Second"],
      0,
    );
    writeSheet(ctx, book.addWorksheet("First"), month, "First", false, 0);
    const copy = new ExcelJS.Workbook();
    await copy.xlsx.load(await book.xlsx.writeBuffer());
    for (const sheet of copy.worksheets) {
      const line = sheet.getSheetValues().find((values) => values?.includes("Sales transfer stock issued"));
      assert.ok(line?.includes(86.67));
    }
  });
  await t.test("manual resale uses the original physical container and posts exactly once", async () => {
    const access = { companyId: 902, userId: "kol-test", companies: [901, 902, 903] };
    const list = async () => (await resale(db, access)).orders;
    assert.equal((await list()).length, 1);
    assert.equal((await resale(db, { ...access, companies: [902, 903] })).orders.length, 0);
    await db.query(
      "INSERT INTO ledger_accounts" +
        fixture
          .split("INSERT INTO ledger_accounts")[1]
          .split("INSERT INTO vouchers")[0]
          .replace(/\(901,901,.*?\),/, "") +
        "INSERT INTO intercompany_relationship_policies" +
        fixture.split("INSERT INTO intercompany_relationship_policies")[1].split("INSERT INTO intercompany_trades")[0],
    );
    const [r] = await list();
    const input = { companyId: 902, orderId: r.id, version: r.version, requestKey: randomUUID(), review: r.review };
    await assert.rejects(resale(db, access, { ...input, review: "bad" }), /changed/);
    await db.query("UPDATE stock_items SET active=false WHERE id=903");
    await assert.rejects(resale(db, access, input), /destination code/);
    await db.query("UPDATE stock_items SET active=true WHERE id=903");
    const run = () =>
      runWithCompanyRequestRuntimeContext(
        {
          userId: "kol-test",
          companyId: 902,
          role: "Owner",
          method: "POST",
          path: "/api/intercompany-container-trading/resales",
          developerBypass: false,
        },
        () => resale(db, access, input),
      );
    await db.query("UPDATE purchase_orders SET freight=1 WHERE company_id=902");
    await assert.rejects(run(), /unchanged/);
    await db.query("UPDATE purchase_orders SET freight=0 WHERE company_id=902");
    await db.query(`CREATE FUNCTION fail_test_resale() RETURNS trigger LANGUAGE plpgsql AS $$
     BEGIN RAISE EXCEPTION 'late resale failure'; END $$;
     CREATE TRIGGER resale_test BEFORE INSERT ON sales_transfer_revisions FOR EACH ROW EXECUTE FUNCTION fail_test_resale()`);
    await assert.rejects(run(), /late resale failure/);
    assert.equal((await rows("SELECT FROM vouchers")).length, 1);
    assert.equal((await rows("SELECT FROM intercompany_trades")).length, 0);
    assert.equal((await rows("SELECT FROM purchase_orders WHERE voucher_id IS NULL")).length, 1);
    assert.equal((await rows("SELECT FROM purchase_orders WHERE company_id=903")).length, 0);
    await db.query("DROP TRIGGER resale_test ON sales_transfer_revisions");
    const result = await run();
    assert.deepEqual(
      await rows(`SELECT v.company_id,e.ledger_account_id,e.supplier_id,e.debit_amount,e.credit_amount
    FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id WHERE v.company_id<>901 ORDER BY v.company_id,e.debit_amount DESC`),
      [
        { company_id: 902, ledger_account_id: 902, supplier_id: null, debit_amount: "86.67", credit_amount: "0.00" },
        { company_id: 902, ledger_account_id: null, supplier_id: 902, debit_amount: "0.00", credit_amount: "86.67" },
        { company_id: 903, ledger_account_id: 905, supplier_id: null, debit_amount: "86.67", credit_amount: "0.00" },
        { company_id: 903, ledger_account_id: null, supplier_id: 903, debit_amount: "0.00", credit_amount: "86.67" },
      ],
    );
    assert.deepEqual(await resale(db, access, input), result);
    await assert.rejects(resale(db, access, { ...input, requestKey: randomUUID() }), /changed/);
    assert.equal((await list()).length, 0);
    assert.equal((await rows("SELECT FROM intercompany_trade_line_links")).length, 3);
    assert.equal((await rows("SELECT FROM containers")).length, 1);
    assert.equal((await rows("SELECT FROM intercompany_trades WHERE state='active'")).length, 1);
    assert.equal((await rows("SELECT FROM vouchers WHERE total_amount=86.67")).length, 3);
    assert.equal((await rows("SELECT FROM inventory WHERE company_id=903")).length, 0);
    assert.equal(
      (
        await rows(
          "SELECT FROM purchase_orders WHERE company_id=903 AND items_total=86.67 AND status='Open' AND supplier_id=903",
        )
      ).length,
      1,
    );
  });

  const exporter = { companyId: 902, userId: "kol-test", companies: [901, 902, 903], canExport: true };
  await t.test("destination workbook round-trips through PO Import and repeat downloads never post", async () => {
    const { files } = await resale(db, exporter);
    assert.equal(files.length, 1);
    assert.equal(files[0].orderId, draft.id);
    await db.query("UPDATE stock_items SET code='00042' WHERE id=903");
    for (let i = 0; i < 2; i++) {
      const file = await downloadResale(db, exporter, draft.id);
      assert.equal(file.filename, files[0].poNumber + ".xlsx");
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(file.bytes);
      const [header, ...data] = book.worksheets[0].getSheetValues().slice(1);
      assert.equal(data.length, 3);
      const records = data.map((row) => Object.fromEntries(header.slice(1).map((key, n) => [key, row[n + 1]])));
      assert.ok(
        records.every(
          (r) =>
            r.Supplier_Code === "SUP903" &&
            r.Item_Barcode === "00042" &&
            r.Currency === "USD" &&
            r.Container_Number === files[0].container,
        ),
      );
      const parsed = await parsePoImportSheetRows(records, {
        allStockItems: [],
        getStockItemByCodeOrAlias: async (code) => (code === "00042" ? { id: 903, name: "Mix" } : undefined),
      });
      assert.equal(parsed.ok, true);
      assert.equal(parsed.preview.length, 1);
      const [po] = parsed.preview;
      assert.deepEqual(po.pos, [files[0].poNumber]);
      assert.equal(po.grandTotal.toFixed(2), "86.67");
      assert.equal(
        po.items.reduce((n, item) => n + item.quantity, 0),
        4,
      );
      assert.ok(po.items.every((item) => item.stockItemId === 903));
    }
    assert.equal((await rows("SELECT FROM vouchers")).length, 3);
    assert.equal((await rows("SELECT FROM purchase_orders")).length, 2);
    assert.equal((await rows("SELECT FROM sales_transfer_revisions WHERE action='resell'")).length, 1);
  });
  await t.test("export is scoped and rejects altered or unrelated orders", async () => {
    const denied = { ...exporter, canExport: false };
    assert.deepEqual((await resale(db, denied)).files, []);
    await assert.rejects(downloadResale(db, denied, draft.id), /permission/);
    await assert.rejects(downloadResale(db, { ...exporter, companies: [901, 902] }, draft.id), /No current/);
    await assert.rejects(downloadResale(db, exporter, randomUUID()), /No current/);
    await assert.rejects(
      deliveryWorkbook({
        goods: "86.67",
        value: "86.67",
        approved: [{ quantity: "2", item: 903, amount: "86.67" }],
        items: [{ quantity: "2", item: 903, code: "00042", rate: "44", amount: "88" }],
      }),
      /reconciles/,
    );
  });
  await t.test("two resales to the same destination keep separate files and totals", async () => {
    await db.query("INSERT INTO stock_item_code_aliases(company_id,stock_item_id,alias_code) VALUES (903,903,'MIX')");
    const id = randomUUID();
    await db.query("BEGIN");
    await saveDraft(db, scope, {
      ...draft,
      id,
      requestKey: randomUUID(),
      lines: [{ ...draft.lines[0], quantity: "1", available: "1.000", value: "3.33" }],
    });
    await db.query("COMMIT");
    await confirm(902, { ...approval, orderId: id, requestKey: randomUUID() });
    const [pending] = (await resale(db, exporter)).orders;
    assert.equal(pending.id, id);
    await resale(db, exporter, {
      companyId: 902,
      orderId: id,
      requestKey: randomUUID(),
      version: pending.version,
      review: pending.review,
    });
    const { files } = await resale(db, exporter);
    assert.equal(files.length, 2);
    assert.notEqual(files[0].poNumber, files[1].poNumber);
    for (const f of files) {
      const file = await downloadResale(db, exporter, f.orderId);
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(file.bytes);
      const lines = book.worksheets[0].getSheetValues().slice(2);
      assert.ok(lines.every((line) => line[1] === f.poNumber && line[2] === f.container));
      assert.equal(
        lines.reduce((total, line) => total + line[5] * line[6], 0).toFixed(2),
        f.orderId === id ? "3.33" : "86.67",
      );
    }
  });
  await t.test(
    "source and Properties charges reconcile once through both POs, vouchers, container and Excel",
    async () => {
      await db.query(
        "UPDATE inventory SET quantity=2,total_value=100,average_rate=50 WHERE location_id=901 AND stock_item_id=901",
      );
      await db.query(
        "INSERT INTO ledger_accounts(id,company_id,code,name,account_type) VALUES (910,901,'AG1','Driver','Transporter Agent'),(911,902,'AG2','Agent','Accounts Payable')",
      );
      const id = randomUUID();
      await db.query("BEGIN");
      await saveDraft(db, scope, {
        ...draft,
        id,
        requestKey: randomUUID(),
        lines: [{ ...draft.lines[0], quantity: "2", available: "2.000", value: "100.00" }],
      });
      await db.query("COMMIT");
      const freight = { id: randomUUID(), type: "Freight", amount: "12.25", accountId: 910, note: "Driver" };
      const source = { ...approval, orderId: id, requestKey: randomUUID(), charges: [freight] };
      await assert.rejects(confirm(902, { ...source, charges: [{ ...freight, accountId: 911 }] }), /payable/);
      await assert.rejects(confirm(902, { ...source, charges: [freight, freight] }), /charge/);
      await assert.rejects(confirm(902, { ...source, charges: [{ ...freight, amount: "-1" }] }), /charge/);
      const first = await confirm(902, source);
      assert.equal((await confirm(902, source)).replayed, true);
      const [pending] = (await resale(db, exporter)).orders;
      assert.equal(pending.sourceCharges, "12.25");
      const charges = [
        { ...freight, id: randomUUID(), accountId: 911, amount: "2.75" },
        { ...freight, id: randomUUID(), type: "Document Charges", accountId: 911, amount: "5" },
      ];
      const input = {
        companyId: 902,
        orderId: id,
        requestKey: randomUUID(),
        version: pending.version,
        review: pending.review,
        charges,
      };
      await assert.rejects(resale(db, exporter, { ...input, charges: [{ ...charges[0], accountId: 910 }] }), /payable/);
      const receipt = await resale(db, exporter, input);
      assert.deepEqual(await resale(db, exporter, input), receipt);
      await assert.rejects(resale(db, exporter, { ...input, charges: [] }), /changed/);
      const container = (await rows("SELECT * FROM containers WHERE container_number=$1", [first.poNumber]))[0];
      assert.equal(container.grand_total, "120.00");
      assert.equal(container.charges_total, "20.00");
      assert.equal(
        (
          await rows(
            "SELECT FROM purchase_orders WHERE container_id=$1 AND items_total=100 AND freight=15 AND document_charges=5",
            [container.id],
          )
        ).length,
        2,
      );
      assert.equal((await rows("SELECT FROM container_charges WHERE container_id=$1", [container.id])).length, 2);
      assert.equal(
        (
          await rows("SELECT confirmed_landed_cost FROM intercompany_import_batch_containers WHERE trade_id=$1", [
            receipt.tradeId,
          ])
        )[0].confirmed_landed_cost,
        "120.00",
      );
      const entries = await rows(
        "SELECT e.* FROM voucher_entries e JOIN sales_transfer_links l ON l.voucher_id=e.voucher_id WHERE l.order_id=$1",
        [id],
      );
      for (const [ledger, amount] of [
        [910, 12.25],
        [911, 7.75],
      ])
        assert.equal(
          entries.filter((e) => e.ledger_account_id === ledger).reduce((v, e) => v + Number(e.credit_amount), 0),
          amount,
        );
      assert.equal(entries.find((e) => e.supplier_id === 901).debit_amount, "112.25");
      assert.equal(entries.find((e) => e.supplier_id === 902).credit_amount, "112.25");
      assert.equal(entries.find((e) => e.supplier_id === 903).credit_amount, "120.00");
      const file = await downloadResale(db, exporter, id);
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(file.bytes);
      const [header, ...data] = book.worksheets[0].getSheetValues().slice(1);
      assert.equal(data.length, 3);
      const parsed = await parsePoImportSheetRows(
        data.map((row) => Object.fromEntries(header.slice(1).map((key, n) => [key, row[n + 1]]))),
        { allStockItems: [], getStockItemByCodeOrAlias: async () => ({ id: 903, name: "Mix" }) },
      );
      assert.equal(parsed.preview[0].grandTotal, 120);
      await db.query("INSERT INTO user_company_roles(company_id,user_id,role) VALUES (903,'kol-test','Owner')");
      await db.query(
        "INSERT INTO ledger_accounts(id,company_id,code,name,account_type) VALUES (912,903,'LOCAL','Receiving agent','Liability')",
      );
      const [trade] = await rows(
        "SELECT trade_id FROM sales_transfer_links WHERE order_id=$1 AND trade_id IS NOT NULL",
        [id],
      );
      const actor = { actorUserId: "kol-test", actorRole: "Owner", initiatingCompanyId: 903 };
      const offload = {
        tradeId: trade.trade_id,
        expectedVersion: 1,
        requestKey: randomUUID(),
        postingDate: draft.date,
        locationId: 903,
        inventoryAccountId: 904,
        arrivalEvidence: "Verified two bales",
        reason: "Receive linked transfer",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
        localCharges: [{ kind: "transport", description: "Local truck", amount: "2.55", creditAccountId: 912 }],
      };
      const receive = (input) =>
        runWithCompanyRequestRuntimeContext(
          {
            userId: "kol-test",
            companyId: 903,
            role: "Owner",
            method: "POST",
            path: "/api/intercompany-container-trading/receive",
            developerBypass: false,
          },
          () => receiveLinkedTrade(input, actor),
        );
      await assert.rejects(receive({ ...offload, locationId: 901 }), /warehouse/);
      const history = async () => (await tracking(db, { ...scope, canReview: true }, id, 0)).orders[0];
      const before = await history();
      assert.equal(before.status, "Destination OTW");
      const count = async () => (await rows("SELECT count(*) FROM vouchers"))[0].count;
      const prior = await count();
      await db.query(`CREATE FUNCTION fail_test_offload() RETURNS trigger LANGUAGE plpgsql AS $test$
      BEGIN RAISE EXCEPTION 'late receipt failure'; END $test$;
      CREATE TRIGGER offload_test BEFORE INSERT ON intercompany_audit_events FOR EACH ROW EXECUTE FUNCTION fail_test_offload()`);
      await assert.rejects(receive(offload), (e) => /late receipt failure/.test(e.cause?.message ?? e.message));
      await db.query("DROP TRIGGER offload_test ON intercompany_audit_events");
      assert.equal(await count(), prior);
      assert.deepEqual(await history(), before);
      assert.deepEqual(await rows("SELECT FROM inventory WHERE company_id=903"), []);
      const received = await receive(offload);
      assert.equal(received.inventoryValue, "122.55");
      assert.equal((await receive(offload)).replayed, true);
      assert.deepEqual(
        await rows("SELECT quantity,total_value FROM inventory WHERE company_id=903 AND stock_item_id=903"),
        [{ quantity: "2.000", total_value: "122.55" }],
      );
      const after = await history();
      assert.equal(after.status, "Received");
      assert.deepEqual(after.revisions, before.revisions);
      assert.equal(after.receipts.length, 1);
      assert.equal(after.receipts[0].cost, "120.00");
      assert.equal(after.receipts[0].local, "2.55");
      assert.equal(after.receipts[0].inventoryValue, "122.55");
      const postedCount = await count();
      await assert.rejects(receive({ ...offload, requestKey: randomUUID() }), /receipt|received/i);
      await assert.rejects(
        correctOrder(
          db,
          { ...scope, canReview: true },
          {
            source: 901,
            orderId: id,
            version: 3,
            requestKey: randomUUID(),
            mode: "reverse",
            date: draft.date,
            reason: "Attempt after receipt",
            evidence: "Negative control",
            confirmGoodsNotReceived: true,
            confirmNoRealCashReversal: true,
          },
        ),
        /offload|recei|changed/i,
      );
      assert.equal(await count(), postedCount);
      assert.deepEqual(await history(), after);
      assert.deepEqual(
        await rows(
          "SELECT voucher_id FROM voucher_entries GROUP BY voucher_id HAVING sum(debit_amount)<>sum(credit_amount)",
        ),
        [],
      );
      assert.deepEqual(await rows("SELECT FROM inventory WHERE company_id=902"), []);
    },
  );
  await t.test("one 3,001-line order survives split rates, resale and a single locally charged receipt", async () => {
    const id = randomUUID();
    await db.query(`BEGIN;
      INSERT INTO locations(id,company_id,code,name)
      SELECT i,901,'L'||i,'Source '||i FROM generate_series(10000,13000)i;
      INSERT INTO inventory(company_id,location_id,stock_item_id,quantity,total_value,average_rate)
      SELECT 901,i,901,3,10,3.3333333 FROM generate_series(10000,13000)i`);
    await saveDraft(db, scope, {
      ...draft,
      id,
      requestKey: randomUUID(),
      lines: Array.from({ length: 3001 }, (_, i) => ({
        locationId: 10000 + i,
        itemId: 901,
        quantity: "3",
        available: "3.000",
        value: "10.00",
      })),
    });
    await db.query("COMMIT");
    await confirm(902, { ...approval, orderId: id, requestKey: randomUUID() });
    const [pending] = (await resale(db, exporter)).orders;
    assert.equal(pending.id, id);
    await resale(db, exporter, {
      companyId: 902,
      orderId: id,
      requestKey: randomUUID(),
      version: pending.version,
      review: pending.review,
    });
    const [trade] = await rows("SELECT trade_id FROM sales_transfer_links WHERE order_id=$1 AND trade_id IS NOT NULL", [
      id,
    ]);
    const totals = await rows(
      `SELECT count(*)::int AS lines,sum(p.line_total) AS amount
      FROM sales_transfer_links l JOIN po_line_items p ON p.po_id=l.po_id
      WHERE l.order_id=$1 GROUP BY l.po_id`,
      [id],
    );
    assert.deepEqual(totals, Array(2).fill({ lines: 6002, amount: "30010.00" }));
    const result = await receiveLinkedTrade(
      {
        tradeId: trade.trade_id,
        expectedVersion: 1,
        requestKey: randomUUID(),
        postingDate: draft.date,
        locationId: 903,
        inventoryAccountId: 904,
        arrivalEvidence: "Verified 9003 bales",
        reason: "Large transfer",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
        localCharges: [{ kind: "transport", description: "Local truck", amount: "0.01", creditAccountId: 912 }],
      },
      { actorUserId: "kol-test", actorRole: "Owner", initiatingCompanyId: 903 },
    );
    assert.equal(result.inventoryValue, "30010.01");
    assert.deepEqual(
      await rows("SELECT quantity,total_value FROM inventory WHERE company_id=903 AND stock_item_id=903"),
      [{ quantity: "9005.000", total_value: "30132.56" }],
    );
    assert.equal(
      (
        await rows(
          "SELECT FROM inventory WHERE location_id BETWEEN 10000 AND 13000 AND (quantity<>0 OR total_value<>0)",
        )
      ).length,
      0,
    );
  });
  await t.test("competing approvals issue the last bale and debit the supplier exactly once", async () => {
    await db.query(
      "UPDATE inventory SET quantity=1,total_value=11,average_rate=11 WHERE location_id=901 AND stock_item_id=901",
    );
    const ids = [randomUUID(), randomUUID()];
    for (const id of ids) {
      await db.query("BEGIN");
      await saveDraft(db, scope, {
        ...draft,
        id,
        requestKey: randomUUID(),
        lines: [{ locationId: 901, itemId: 901, quantity: "1", available: "1.000", value: "11.00" }],
      });
      await db.query("COMMIT");
    }
    const balance = async () =>
      (
        await rows(
          "SELECT sum(debit_amount-credit_amount)::numeric(20,2) AS amount FROM voucher_entries WHERE supplier_id=901",
        )
      )[0].amount;
    const before = await balance();
    const other = new pg.Client({ connectionString });
    await other.connect();
    try {
      const results = await Promise.allSettled(
        [db, other].map((client, i) =>
          confirmSalesTransfer(client, scope, { ...approval, orderId: ids[i], requestKey: randomUUID() }, 902),
        ),
      );
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      const failed = results.find((r) => r.status === "rejected");
      assert.match(String(failed.reason.cause ?? failed.reason), /stock|serializ|concurrent/i);
      assert.deepEqual(
        await rows("SELECT quantity,total_value FROM inventory WHERE location_id=901 AND stock_item_id=901"),
        [{ quantity: "0.000", total_value: "0.00" }],
      );
      assert.equal(
        (await rows("SELECT FROM sales_transfer_links WHERE order_id=ANY($1::uuid[]) AND po_id IS NOT NULL", [ids]))
          .length,
        1,
      );
      assert.equal(
        (await rows("SELECT $1::numeric-$2::numeric AS delta", [await balance(), before]))[0].delta,
        "11.00",
      );
    } finally {
      await other.end();
    }
  });
});
