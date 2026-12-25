/**
 * Two people editing the same credit note, stock transfer, purchase or purchase
 * order (real routes, real database). The second save, made against the version
 * both opened, is refused with 409 STALE_DOCUMENT and changes nothing; the same
 * save without a version still works, for older clients. Payment, receipt and
 * journal vouchers are covered by tests/voucher-edit-version.test.ts.
 */
import { describe, expect, it } from "vitest";

import { ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { call, ok, type Method } from "./helpers/routeReplies";

const ERP = { companyType: "erp" } as const;
const DATE = "2026-04-01";

async function versionAt(w: FactoryWorld, url: string): Promise<string> {
  const { editVersion } = await ok(w, "get", url);
  expect(editVersion).toMatch(/^[0-9a-f]{32}$/);
  return editVersion as string;
}

async function expectStale(w: FactoryWorld, method: Method, url: string, body: object) {
  const refused = await call(w, method, url, body);
  expect(refused.status, refused.text).toBe(409);
  expect(refused.body.code).toBe("STALE_DOCUMENT");
  expect(refused.body.message).toMatch(/someone else saved this document/i);
}

async function stockWorld(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const shop = await insert("locations", { company_id: w.companyId, code: `${w.tag}S`, name: "Shop" });
  const item = await insert("stock_items", { company_id: w.companyId, code: `${w.tag}I`, name: "Shirts", uom: "PC" });
  await insert("inventory", {
    company_id: w.companyId,
    location_id: w.locationId,
    stock_item_id: item,
    quantity: 100,
    average_rate: 5,
    total_value: 500,
  });
  return { insert, shop, item };
}

describe("a credit note opened by two people", () => {
  it("keeps the first save, refuses the second, and accepts an edit without a version", () =>
    withFactoryWorld(async (w) => {
      const { item } = await stockWorld(w);
      const cash = await ledger(w, "1001", "Cash");
      const body = (quantity: string, extra: object = {}) => ({
        noteType: "Credit Note",
        voucherDate: DATE,
        cashAccountId: cash,
        cashAccountType: "ledger",
        description: "Returned goods",
        items: [{ stockItemId: item, locationId: w.locationId, quantity, refundRate: "5", inventoryCost: "5" }],
        ...extra,
      });
      const created = await call(w, "post", "/api/credit-notes", body("1"));
      expect(created.status, created.text).toBeLessThan(300);
      const url = `/api/credit-notes/${created.body.voucherId}`;
      const quantity = async () =>
        (
          await w.q<{ n: number }>(`SELECT quantity::float8 AS n FROM credit_note_items WHERE voucher_id = $1`, [
            created.body.voucherId,
          ])
        )[0].n;

      const opened = await versionAt(w, url);
      await ok(w, "patch", url, body("2", { expectedVersion: opened }));
      await expectStale(w, "patch", url, body("3", { expectedVersion: opened }));
      expect(await quantity()).toBe(2);

      await ok(w, "patch", url, body("4"));
      expect(await quantity()).toBe(4);
    }, ERP));

  it("notices a change of its item lines that leaves the ledger as it was", () =>
    withFactoryWorld(async (w) => {
      const { item, insert } = await stockWorld(w);
      const voucherId = await insert("vouchers", {
        company_id: w.companyId,
        voucher_number: `${w.tag}CN`,
        voucher_type: "Credit Note",
        voucher_date: DATE,
        total_amount: "10",
      });
      const line = await insert("credit_note_items", {
        voucher_id: voucherId,
        stock_item_id: item,
        location_id: w.locationId,
        quantity: "2",
        rate: "5",
        inventory_cost: "5",
        total_value: "10",
      });
      const url = `/api/vouchers/${voucherId}`;
      const before = await versionAt(w, url);
      await w.q(`UPDATE credit_note_items SET inventory_cost = 4 WHERE id = $1`, [line]);
      expect(await versionAt(w, url)).not.toBe(before);
    }, ERP));
});

describe("a stock transfer opened by two people", () => {
  async function transferWorld(w: FactoryWorld) {
    const { insert, shop, item } = await stockWorld(w);
    const voucherId = await insert("vouchers", {
      company_id: w.companyId,
      voucher_number: `${w.tag}T`,
      voucher_type: "Stock Transfer",
      voucher_date: DATE,
      total_amount: "20",
      optional: true,
      description: "To the shop",
    });
    const transferId = await insert("stock_transfer_vouchers", {
      voucher_id: voucherId,
      source_location_id: w.locationId,
      destination_location_id: shop,
      notes: "To the shop",
    });
    await insert("stock_transfer_items", {
      transfer_id: transferId,
      stock_item_id: item,
      source_location_id: w.locationId,
      quantity: 4,
      rate: 5,
      total_amount: 20,
    });
    const header = `/api/vouchers/${voucherId}`;
    const lines = `/api/stock-transfers/${transferId}`;
    const items = (quantity: number) => ({
      destinationLocationId: shop,
      notes: "To the shop",
      items: [{ stockItemId: item, sourceLocationId: w.locationId, quantity, rate: 5 }],
    });
    const quantity = async () =>
      (
        await w.q<{ n: number }>(`SELECT quantity::float8 AS n FROM stock_transfer_items WHERE transfer_id = $1`, [
          transferId,
        ])
      )[0].n;
    return { voucherId, shop, item, header, lines, items, quantity };
  }

  it("saves header then lines with the version of each step, and refuses the second person's first step", () =>
    withFactoryWorld(async (w) => {
      const t = await transferWorld(w);
      const opened = await versionAt(w, `/api/stock-transfers?voucherId=${t.voucherId}`);
      expect(await versionAt(w, t.header)).toBe(opened);

      const saved = await ok(w, "patch", t.header, {
        voucherDate: "2026-04-02",
        description: "To the shop",
        expectedVersion: opened,
      });
      expect(saved.editVersion).not.toBe(opened);
      const done = await ok(w, "put", t.lines, { ...t.items(6), expectedVersion: saved.editVersion });
      expect(done.editVersion).toBe(await versionAt(w, t.header));
      expect(await t.quantity()).toBe(6);

      const late = { voucherDate: DATE, description: "Old", expectedVersion: opened };
      await expectStale(w, "patch", t.header, late);
      await expectStale(w, "patch", t.header, { description: "Old", expectedVersion: opened });
      await expectStale(w, "put", t.lines, { ...t.items(9), expectedVersion: opened });
      expect(await t.quantity()).toBe(6);
      expect((await ok(w, "get", t.header)).voucherDate).toBe("2026-04-02");
    }, ERP));

  it("refuses to reopen a posted transfer from an old version", () =>
    withFactoryWorld(async (w) => {
      const t = await transferWorld(w);
      const draft = await versionAt(w, t.header);
      await ok(w, "post", `${t.header}/finalize`, {});
      await expectStale(w, "patch", t.header, { optional: true, expectedVersion: draft });
      expect((await ok(w, "get", t.header)).optional).toBe(false);

      const posted = await versionAt(w, t.header);
      const reopened = await ok(w, "patch", t.header, { optional: true, expectedVersion: posted });
      expect(reopened.editVersion).toBe(await versionAt(w, t.header));
      expect((await ok(w, "get", t.header)).optional).toBe(true);
    }, ERP));

  it("checks the one-step edit of a posted and of a draft transfer", () =>
    withFactoryWorld(async (w) => {
      const t = await transferWorld(w);
      const url = `${t.header}/transfer`;
      const body = (quantity: number, extra: object = {}) => ({
        destinationLocationId: t.shop,
        description: "To the shop",
        items: [{ stockItemId: t.item, sourceLocationId: w.locationId, quantity, rate: 5 }],
        ...extra,
      });
      const draft = await versionAt(w, t.header);
      await ok(w, "patch", url, body(5, { expectedVersion: draft }));
      await expectStale(w, "patch", url, body(9, { expectedVersion: draft }));
      await ok(w, "post", `${t.header}/finalize`, {});
      const posted = await versionAt(w, t.header);
      await ok(w, "patch", url, body(7, { expectedVersion: posted }));
      await expectStale(w, "patch", url, body(9, { expectedVersion: posted }));
      expect(await t.quantity()).toBe(7);
    }, ERP));

  it("still accepts both steps without a version", () =>
    withFactoryWorld(async (w) => {
      const t = await transferWorld(w);
      await ok(w, "patch", t.header, { voucherDate: "2026-04-03", description: "To the shop" });
      await ok(w, "put", t.lines, t.items(8));
      expect(await t.quantity()).toBe(8);
      await ok(w, "patch", `${t.header}/transfer`, { ...t.items(3), description: "To the shop" });
      expect(await t.quantity()).toBe(3);
    }, ERP));
});

describe("a purchase order opened by two people", () => {
  async function purchaseWorld(w: FactoryWorld) {
    const { insert, item } = await stockWorld(w);
    const purchases = await ledger(w, "5001", "Purchases");
    const supplierAccount = await ledger(w, "2001", "Liability");
    const supplier = await insert("suppliers", {
      company_id: w.companyId,
      code: `${w.tag}S`,
      legal_name: "Baler Ltd",
      email: "baler@example.test",
    });
    const container = await insert("containers", {
      company_id: w.companyId,
      supplier_id: supplier,
      container_number: `${w.tag}C`,
      import_date: DATE,
      status: "OTW",
    });
    const voucherId = await insert("vouchers", {
      company_id: w.companyId,
      voucher_number: `${w.tag}P`,
      voucher_type: "Purchase",
      voucher_date: DATE,
      total_amount: "100",
      description: "Purchase",
    });
    await insert("voucher_entries", { voucher_id: voucherId, ledger_account_id: purchases, debit_amount: "100" });
    await insert("voucher_entries", {
      voucher_id: voucherId,
      ledger_account_id: supplierAccount,
      credit_amount: "100",
    });
    const order = (number: string, extra: object = {}) =>
      insert("purchase_orders", {
        company_id: w.companyId,
        container_id: container,
        supplier_id: supplier,
        po_number: `${w.tag}${number}`,
        items_total: "100",
        currency: "USD",
        ...extra,
      });
    const addLine = (po: number) =>
      insert("po_line_items", {
        po_id: po,
        stock_item_id: item,
        item_name: "Shirts",
        quantity: "10",
        rate: "10",
        line_total: "100",
      });
    const po = await order("P1", { voucher_id: voucherId });
    const withoutVoucher = await order("P2");
    await addLine(po);
    const looseLine = await addLine(withoutVoucher);
    const itemsBody = (quantity: string, extra: object = {}) => ({
      items: [{ stockItemId: item, itemName: "Shirts", quantity, rate: "10" }],
      ...extra,
    });
    return { po, withoutVoucher, looseLine, voucherId, itemsBody };
  }

  it("keeps the first save of its lines or charges, refuses the second, and accepts one without a version", () =>
    withFactoryWorld(async (w) => {
      const p = await purchaseWorld(w);
      const url = `/api/purchase-orders/${p.po}`;
      const opened = await versionAt(w, url);
      await ok(w, "patch", url, p.itemsBody("12", { expectedVersion: opened }));
      await expectStale(w, "patch", url, p.itemsBody("15", { expectedVersion: opened }));
      await expectStale(w, "patch", url, { freight: "7", expectedVersion: opened });
      expect(await ok(w, "get", url)).toMatchObject({ itemsTotal: "120.00", freight: "0" });

      const reloaded = await versionAt(w, url);
      await ok(w, "patch", url, { freight: "7", expectedVersion: reloaded });
      await expectStale(w, "patch", url, { freight: "8", expectedVersion: reloaded });
      await ok(w, "patch", url, p.itemsBody("15"));
      await ok(w, "patch", url, { freight: "9" });
      expect(await ok(w, "get", url)).toMatchObject({ itemsTotal: "150.00", freight: "9" });
    }, ERP));

  it("notices a changed line on an order that has no voucher", () =>
    withFactoryWorld(async (w) => {
      const p = await purchaseWorld(w);
      const url = `/api/purchase-orders/${p.withoutVoucher}`;
      const opened = await versionAt(w, url);
      await w.q(`UPDATE po_line_items SET item_name = 'Shirts B' WHERE id = $1`, [p.looseLine]);
      await expectStale(w, "patch", url, { poNumber: `${w.tag}P9`, expectedVersion: opened });
    }, ERP));

  it("checks the edit of its purchase voucher", () =>
    withFactoryWorld(async (w) => {
      const p = await purchaseWorld(w);
      const voucher = `/api/vouchers/${p.voucherId}`;
      const opened = await versionAt(w, voucher);
      await ok(w, "patch", `${voucher}/purchase`, p.itemsBody("11", { expectedVersion: opened }));
      await expectStale(w, "patch", `${voucher}/purchase`, p.itemsBody("20", { expectedVersion: opened }));
      await ok(w, "patch", `${voucher}/purchase`, p.itemsBody("13"));
      expect((await ok(w, "get", voucher)).totalAmount).toMatch(/^130/);
    }, ERP));
});

describe("a voucher replaced with all its entries", () => {
  it("refuses a stale replacement and accepts one without a version", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const cash = await ledger(w, "1001", "Cash");
      const rent = await ledger(w, "5002", "Expense");
      const voucherId = await insert("vouchers", {
        company_id: w.companyId,
        voucher_number: `${w.tag}J`,
        voucher_type: "Journal",
        voucher_date: DATE,
        total_amount: "10",
      });
      await insert("voucher_entries", { voucher_id: voucherId, ledger_account_id: rent, debit_amount: "10" });
      await insert("voucher_entries", { voucher_id: voucherId, ledger_account_id: cash, credit_amount: "10" });
      const body = (amount: string, extra: object = {}) => ({
        voucher: { voucherType: "Journal", voucherDate: DATE, description: "Rent" },
        entries: [
          { ledgerAccountId: rent, debitAmount: amount, creditAmount: "0" },
          { ledgerAccountId: cash, debitAmount: "0", creditAmount: amount },
        ],
        ...extra,
      });
      const header = `/api/vouchers/${voucherId}`;
      const url = `${header}/with-entries`;
      const opened = await versionAt(w, header);
      await ok(w, "put", url, body("20", { expectedVersion: opened }));
      await expectStale(w, "put", url, body("30", { expectedVersion: opened }));
      expect((await ok(w, "get", header)).totalAmount).toMatch(/^20/);
      await ok(w, "put", url, body("40"));
      expect((await ok(w, "get", header)).totalAmount).toMatch(/^40/);
    }, ERP));
});
