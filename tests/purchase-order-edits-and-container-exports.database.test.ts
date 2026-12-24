/**
 * An ERP container with two purchase orders: rewriting lines and charges,
 * freight paid from another account, prices from a spreadsheet, what is locked
 * once the stock has been received, and what a user without costs may export.
 */
import { describe, expect, it } from "vitest";

import { ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";

async function purchaseWorld(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const purchases = await ledger(w, "5001", "Purchases");
  const freightAccount = await ledger(w, "2009", "Liability");
  const supplierAccount = await ledger(w, "2001", "Liability");
  const supplier = await insert("suppliers", {
    company_id,
    code: `${w.tag}S`,
    legal_name: "Baler Ltd",
    email: "baler@example.test",
  });
  const container = await insert("containers", {
    company_id,
    supplier_id: supplier,
    container_number: `${w.tag}C1`,
    import_date: "2026-04-01",
    status: "OTW",
  });
  const item = (name: string) => insert("stock_items", { company_id, code: `${w.tag}${name}`, name, uom: "BALE" });
  const shirts = await item("Shirts");
  const shoes = await item("Shoes");
  const voucher = await insert("vouchers", {
    company_id,
    voucher_number: `${w.tag}V`,
    voucher_type: "Purchase",
    voucher_date: "2026-04-01",
    total_amount: "100",
    description: "Purchase",
  });
  await insert("voucher_entries", { voucher_id: voucher, ledger_account_id: purchases, debit_amount: "100" });
  await insert("voucher_entries", { voucher_id: voucher, ledger_account_id: supplierAccount, credit_amount: "100" });
  const order = (number: string, extra: Record<string, unknown> = {}) =>
    insert("purchase_orders", {
      company_id,
      container_id: container,
      supplier_id: supplier,
      po_number: `${w.tag}${number}`,
      items_total: "100",
      currency: "USD",
      ...extra,
    });
  const po = await order("P1", { voucher_id: voucher });
  const other = await order("P2", { items_total: "40", freight: "5", discount: "1" });
  const line = (poId: number, stock: number, name: string, quantity: string, rate: string, total: string) =>
    insert("po_line_items", {
      po_id: poId,
      stock_item_id: stock,
      item_name: name,
      quantity,
      rate,
      line_total: total,
    });
  const first = await line(po, shirts, "Shirts", "10", "10", "100");
  const second = await line(other, shoes, "Shoes", "4", "10", "40");
  const entries = () =>
    w.q(
      `SELECT ledger_account_id AS account, debit_amount::float8 AS dr, credit_amount::float8 AS cr
         FROM voucher_entries WHERE voucher_id = $1 ORDER BY debit_amount DESC, credit_amount DESC`,
      [voucher]
    );
  const total = async () =>
    (await w.q<{ t: string }>(`SELECT grand_total AS t FROM containers WHERE id = $1`, [container]))[0].t;
  return {
    insert,
    purchases,
    freightAccount,
    supplierAccount,
    container,
    shirts,
    shoes,
    po,
    other,
    first,
    second,
    entries,
    total,
  };
}

describe("editing a purchase order", () => {
  it("reprices the order, its voucher and the container, and splits out freight paid elsewhere", () =>
    withFactoryWorld(
      async (w) => {
        const p = await purchaseWorld(w);
        const url = `/api/purchase-orders/${p.po}`;
        const items = [{ stockItemId: p.shirts, itemName: "Shirts", quantity: "12", rate: "10" }];
        const charges = { freight: "20", surcharge: "3", documentCharges: "2", discount: "5" };
        const edited = await ok(w, "patch", url, { items, ...charges, poNumber: `${w.tag}P1B`, status: "OTW" });
        expect(edited).toMatchObject({ itemsTotal: "120.00", freight: "20.00", supplierName: "Baler Ltd" });
        expect(await p.entries()).toEqual([
          { account: p.purchases, dr: 140, cr: 0 },
          { account: p.supplierAccount, dr: 0, cr: 140 },
        ]);
        expect(await p.total()).toBe("184.00");
        const kinds = () =>
          w.q(
            `SELECT charge_type AS t, amount::float8 AS a FROM container_charges WHERE container_id = $1 ORDER BY 1`,
            [p.container]
          );
        expect(await kinds()).toEqual([
          { t: "Discount", a: -5 },
          { t: "Document Charges", a: 2 },
          { t: "Freight", a: 20 },
          { t: "Surcharge", a: 3 },
        ]);
        await ok(w, "patch", url, { items, freight: "25", surcharge: "0", documentCharges: "0", discount: "0" });
        expect(await kinds()).toEqual([{ t: "Freight", a: 25 }]);

        const own = {
          items,
          freightPaidBy: "own",
          freightOwnAccountId: p.freightAccount,
          freightParentAccountId: null,
        };
        expect(await ok(w, "patch", url, own)).toMatchObject({ freightPaidBy: "own", freight: "25.00" });
        expect(await p.entries()).toEqual([
          { account: p.purchases, dr: 120, cr: 0 },
          { account: p.supplierAccount, dr: 0, cr: 120 },
        ]);

        const sync = `${url}/sync-parent-voucher`;
        expect(await ok(w, "post", sync, {})).toMatchObject({ found: false, updated: false });
        const parent = { freightPaidBy: "parent", freightOwnAccountId: null, freightParentAccountId: p.freightAccount };
        await ok(w, "patch", url, parent);
        const split = [
          { account: p.purchases, dr: 145, cr: 0 },
          { account: p.supplierAccount, dr: 0, cr: 120 },
          { account: p.freightAccount, dr: 0, cr: 25 },
        ];
        expect(await p.entries()).toEqual(split);
        expect(await ok(w, "post", sync, {})).toMatchObject({ found: true, amount: "145.00", updatedVouchers: 1 });
        expect(await p.entries()).toEqual(split);
        await expectReplies(w, [
          ["post", `/api/purchase-orders/${MISSING_ID}/sync-parent-voucher`, {}, 404],
          ["post", "/api/purchase-orders/x/sync-parent-voucher", {}, 400],
          ["patch", `/api/purchase-orders/${MISSING_ID}`, { freight: "1" }, 404],
          ["patch", url, { freightOwnAccountId: MISSING_ID }, 400, "Freight ledger account must belong"],
          ["get", "/api/purchase-orders/next-po-number", null, 400],
        ]);
      },
      { companyType: "erp" }
    ));

  it("is locked to its receipt once the container is offloaded, apart from the labels", () =>
    withFactoryWorld(
      async (w) => {
        const p = await purchaseWorld(w);
        await w.q(`UPDATE containers SET status = 'OFFLOADED' WHERE id = $1`, [p.container]);
        const url = `/api/purchase-orders/${p.po}`;
        const same = { stockItemId: p.shirts, quantity: "10", rate: "10" };
        await expectReplies(w, [
          ["patch", url, { items: [{ ...same, stockItemId: p.shoes }] }, 400, "Cannot change stock items"],
          ["patch", url, { items: [{ ...same, rate: "11" }] }, 409, "item total"],
          ["patch", url, { items: [same], currency: "EUR" }, 409, "Cannot change purchase currency"],
          ["patch", url, { currency: "EUR" }, 409, "Cannot change purchase currency"],
          ["patch", url, { itemsTotal: "120" }, 409, "locked to its posted inventory receipt"],
          ["patch", url, { freight: "9" }, 409],
          ["patch", url, { items: [{ ...same, itemName: "Other" }] }, 409, "require its original line ID"],
          ["patch", url, { items: [{ ...same, itemName: "Shirts" }] }, 200],
        ]);
        const renamed = await ok(w, "patch", url, { items: [{ ...same, id: p.first, itemName: "Shirts A" }] });
        expect(renamed.items).toMatchObject([{ id: p.first, itemName: "Shirts A", lineTotal: "100.00" }]);
      },
      { companyType: "erp" }
    ));
});

describe("container prices and exports", () => {
  it("previews spreadsheet prices line by line and applies only this container's lines", () =>
    withFactoryWorld(
      async (w) => {
        const p = await purchaseWorld(w);
        const url = `/api/containers/${p.container}/price-import`;
        const hats = await p.insert("stock_items", {
          company_id: w.companyId,
          code: `${w.tag}Hats`,
          name: "Hats",
          uom: "BALE",
        });
        expect(hats).toBeGreaterThan(0);
        const rows = [
          { barcode: "", price: "5" },
          { barcode: `${w.tag}Shirts`, price: "abc" },
          { barcode: `${w.tag}Shirts`, price: "-1" },
          { barcode: "nowhere", price: 5 },
          { barcode: `${w.tag}Hats`, price: "5" },
          { barcode: `${w.tag}Shoes`, price: "10" },
          { barcode: `${w.tag}Shirts`, price: "12.5" },
        ];
        const { preview } = await ok(w, "post", `${url}/preview`, { rows });
        expect(preview.map((row: { status: string }) => row.status)).toEqual([
          "invalid",
          "invalid_price",
          "invalid_price",
          "not_found",
          "not_in_container",
          "no_change",
          "will_update",
        ]);
        expect(preview[6]).toMatchObject({ lineItemIds: [p.first], currentRate: 10, newRate: 12.5 });
        const empty = await p.insert("containers", {
          company_id: w.companyId,
          supplier_id: (
            await w.q<{ id: number }>(`SELECT supplier_id AS id FROM containers WHERE id = $1`, [p.container])
          )[0].id,
          container_number: `${w.tag}C2`,
          import_date: "2026-04-02",
        });
        await expectReplies(w, [
          ["post", `${url}/preview`, { rows: [] }, 400, "No rows provided"],
          ["post", `${url}/apply`, { rows: [] }, 400, "No rows provided"],
          ["post", `/api/containers/${empty}/price-import/preview`, { rows }, 400, "No purchase orders found"],
          ["post", `/api/containers/${MISSING_ID}/price-import/preview`, { rows }, 404],
        ]);
        expect(await ok(w, "post", `${url}/apply`, { rows: [{ newRate: "5" }] })).toMatchObject({ updated: 0 });
        const applied = await ok(w, "post", `${url}/apply`, {
          rows: [
            { lineItemIds: [p.first, MISSING_ID], newRate: "12.5" },
            { lineItemIds: [p.second], newRate: "-1" },
            { newRate: "3" },
          ],
        });
        expect(applied).toMatchObject({ success: true, updated: 1 });
        expect(await p.total()).toBe("169.00");
      },
      { companyType: "erp" }
    ));

  it("export every amount to those who may see costs and only quantities to the others", () =>
    withFactoryWorld(
      async (w) => {
        const p = await purchaseWorld(w);
        const offload = await p.insert("container_offloads", {
          container_id: p.container,
          location_id: w.locationId,
          duties: "7",
          total_bales: "14",
          total_charges: "7",
          additional_cost_per_bale: "0.5",
          optional: false,
        });
        await p.insert("container_offload_items", {
          offload_id: offload,
          stock_item_id: p.shirts,
          quantity: "10",
          rate: "10.5",
          total_value: "105",
        });
        await w.q(`UPDATE containers SET item_name = 'Mixed', rate_per_kg = 1.5, total_kg = 900 WHERE id = $1`, [
          p.container,
        ]);
        const url = `/api/containers/${p.container}/export`;
        const full = await ok(w, "get", url);
        expect(full.container).toMatchObject({ itemName: "Mixed", supplierName: "Baler Ltd" });
        expect(Number(full.container.ratePerKg)).toBe(1.5);
        expect(full.purchaseOrders[0].lineItems[0]).toMatchObject({ stockItemName: "Shirts", lineTotal: "100.00" });
        expect(full.offload).toMatchObject({ locationName: "Yard", duties: "7.00" });
        expect(full.offload.offloadItems[0]).toMatchObject({ stockItemName: "Shirts", totalValue: "105.00" });

        const manager = await w.agentFor("Manager");
        const seen = await manager.get(url);
        expect([seen.status, seen.body.offload.duties]).toEqual([200, "7.00"]);
        await w.q(
          `UPDATE users SET hidden_erp_cost_fields = '{container_costs}'
            WHERE id IN (SELECT user_id FROM user_company_roles WHERE company_id = $1 AND role = 'Manager')`,
          [w.companyId]
        );
        const hidden = (await manager.get(url)).body;
        expect(hidden.container).toMatchObject({
          grandTotal: null,
          itemsTotal: null,
          chargesTotal: null,
          ratePerKg: null,
        });
        for (const order of hidden.purchaseOrders)
          expect(order).toMatchObject({ itemsTotal: null, freight: null, discount: null, surcharge: null });
        expect(hidden.purchaseOrders[0].lineItems[0]).toMatchObject({ rate: null, lineTotal: null });
        expect(Number(hidden.purchaseOrders[0].lineItems[0].quantity)).toBe(10);
        expect(hidden.offload).toMatchObject({ duties: null, totalCharges: null, additionalCostPerBale: null });
        expect(hidden.offload.offloadItems[0]).toMatchObject({ rate: null, totalValue: null });

        for (const agent of [w.agent, manager]) {
          const book = await agent.get("/api/containers/export-all");
          expect([book.status, book.headers["content-type"]]).toEqual([
            200,
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          ]);
        }
        await expectReplies(w, [
          ["get", `/api/containers/${MISSING_ID}/export`, null, 404],
          ["get", "/api/containers/x/export", null, 400],
        ]);
      },
      { companyType: "erp" }
    ));
});
