/**
 * The figures behind the supplier profit check: which purchase price, cost
 * and selling price each article uses when some of them are missing.
 */
import { describe, expect, it } from "vitest";

import {
  buildSupplierProfitRows,
  consolidateProfitSourceItems,
  type ProfitSourceItem,
} from "../server/services/supplier-profit-check/analysis-core";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const source = (id: number | string, over: Partial<ProfitSourceItem> = {}): ProfitSourceItem => ({
  id,
  code: `C${id}`,
  name: `Item ${id}`,
  stock_group_id: null,
  stock_group_name: null,
  proforma_qty: null,
  proforma_price: null,
  proforma_barcode: null,
  ...over,
});

describe("articles listed twice", () => {
  it("joins them into one row, adding quantities and keeping what either row knows", () => {
    const rows = consolidateProfitSourceItems([
      source("7", { proforma_qty: "3" }),
      source(7, { proforma_qty: "", proforma_price: "2.5", proforma_barcode: "B7", unresolved: true }),
      source(8),
      source(8, { proforma_qty: "abc" }),
      source(9),
      source(9, { proforma_qty: 4 }),
      source(0),
      source("x"),
    ]);
    expect(rows.map((row) => [row.id, row.proforma_qty])).toEqual([
      [7, 3],
      [8, null],
      [9, 4],
    ]);
    expect(rows[0]).toMatchObject({ proforma_price: "2.5", proforma_barcode: "B7", unresolved: true });
  });
});

describe("where each price comes from", () => {
  it("uses stock value, then another supplier's order, then the proforma, and says which", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      expect(await buildSupplierProfitRows({ companyId: w.companyId, supplierId: null, items: [] })).toEqual([]);
      const item = (code: string) =>
        insert("stock_items", { company_id: w.companyId, code, name: code, uom: "BALE", selling_price: "0" });
      const stocked = await item("STK");
      const emptied = await item("EMP");
      const ordered = await item("ORD");
      const unknown = await item("UNK");
      const stock = (id: number, quantity: string, total: string, rate: string) =>
        insert("inventory", {
          company_id: w.companyId,
          location_id: w.locationId,
          stock_item_id: id,
          quantity,
          total_value: total,
          average_rate: rate,
        });
      await stock(stocked, "10", "50", "5");
      await stock(emptied, "0", "0", "3");
      await stock(unknown, "0", "0", "0");
      const supplierId = await insert("suppliers", {
        company_id: w.companyId,
        code: "SP",
        legal_name: "Mill",
        email: "m@test.invalid",
      });
      const containerId = await insert("containers", {
        company_id: w.companyId,
        container_number: "PRFU1234567",
        supplier_id: supplierId,
        import_date: "2026-05-01",
      });
      const poId = await insert("purchase_orders", {
        company_id: w.companyId,
        container_id: containerId,
        supplier_id: supplierId,
        po_number: "PO-P",
      });
      await insert("po_line_items", {
        po_id: poId,
        stock_item_id: ordered,
        item_name: "ORD",
        quantity: "1",
        rate: "6",
        line_total: "6",
      });
      for (const [id, price] of [
        [stocked, "9"],
        [ordered, "0"],
      ] as const) {
        await insert("stock_item_location_prices", {
          stock_item_id: id,
          location_id: w.locationId,
          selling_price: price,
        });
      }
      const voucher = await insert("vouchers", {
        company_id: w.companyId,
        voucher_number: "S-1",
        voucher_type: "Sales",
        voucher_date: "2026-05-10",
        total_amount: "16",
      });
      const sale = (id: number, quantity: string, total: string) =>
        insert("sales_items", {
          voucher_id: voucher,
          stock_item_id: id,
          quantity,
          selling_price: "8",
          cost_price: "5",
          total_sales: total,
          total_cost: "10",
          profit: "6",
        });
      await sale(stocked, "2", "16");
      // A line of no quantity has no average price.
      await sale(emptied, "0", "0");

      const items = [stocked, emptied, ordered, unknown]
        .map((id) => source(id))
        .concat(source(-1, { proforma_price: "4", proforma_qty: "2" }));
      const run = (over: Partial<Parameters<typeof buildSupplierProfitRows>[0]>) =>
        buildSupplierProfitRows({ companyId: w.companyId, supplierId: null, items, ...over });
      const rows = await run({ sellPriceSource: "location_group", locationId: w.locationId });
      const pick = rows.map((r) => [r.stockItemId, r.inventoryAvgCost, r.nCostSource, r.poPrice, r.poPriceSource]);
      expect(pick).toEqual([
        [stocked, 5, "inventory", null, "missing"],
        [emptied, 3, "inventory", null, "missing"],
        [ordered, 6, "po_fallback", 6, "any_po_fallback"],
        [unknown, 0, "missing", null, "missing"],
        [-1, 0, "missing", 4, "proforma_unresolved"],
      ]);
      expect(rows[0]).toMatchObject({
        avgSellingPrice: 8,
        salesQty: 2,
        estimatedProfit: 3,
        profitPercent: 37.5,
        status: "gaining",
        groupSellingPrice: 9,
        configPrice: 9,
      });
      expect(rows[1]).toMatchObject({ avgSellingPrice: null, salesQty: 0, status: "no_sales_data" });
      expect(rows[2].groupSellingPrice).toBeNull();
      expect(rows[4]).toMatchObject({ unresolved: true, proformaQty: 2 });

      const later = await run({
        supplierId,
        fromDate: "2026-06-01",
        toDate: "2026-06-30",
        sellPriceSource: "location_group",
      });
      expect(later[0]).toMatchObject({ avgSellingPrice: null, salesQty: 0, groupSellingPrice: null });
      expect(later[2]).toMatchObject({ poPriceSource: "selected_supplier_po", nCost: 6 });
    });
  });
});
