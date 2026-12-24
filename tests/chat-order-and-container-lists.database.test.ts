/** What the assistant lists about customer orders, containers and counter sales, with and without a filter. */
import { describe, expect, it } from "vitest";
import { askReport } from "./helpers/chatReport";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld } from "./helpers/reportCaseWorld";

describe("order and container lists", () => {
  it("lists customer orders of the period, optionally of one status", () =>
    withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const customer = await insert("customers", { company_id: w.companyId, code: w.tag, legal_name: "Big Buyer" });
      const order = (date: string, over: Record<string, unknown> = {}) =>
        insert("customer_orders", { company_id: w.companyId, customer_id: customer, order_date: date, ...over });
      await order("2026-03-01", {
        invoice_number: "INV-1",
        status: "FINALIZED",
        grand_total: 500,
        total_qty_bales: 12,
        destination: "Lusaka",
      });
      await order("2026-02-01", { status: "DRAFT" });
      await order("2025-12-31", { status: "DRAFT" });

      const all = await askReport(w.companyId, "customer_order_status");
      expect(all.result).toMatchObject({ title: "Customer Orders", subtitle: "2026-01-01 → 2026-06-30 · 2 order(s)" });
      expect(all.rows).toEqual([
        ["INV-1", "Big Buyer", "2026-03-01", "FINALIZED", "500.00", "12", "Lusaka"],
        ["—", "Big Buyer", "2026-02-01", "DRAFT", "0.00", "0", "—"],
      ]);
      const finalized = await askReport(w.companyId, "customer_order_status", { entityName: "finalized" });
      expect(finalized.result.title).toBe("Customer Orders — FINALIZED");
      expect(finalized.rows).toHaveLength(1);
      expect((await askReport(w.companyId, "customer_order_status", { entityName: "void" })).result.noData).toBe(true);
    }));

  it("lists containers of the period, optionally of one status", () =>
    withReportWorld(async (w) => {
      const insert = rowInserter(w.one);
      const supplier = await insert("suppliers", {
        company_id: w.companyId,
        code: w.tag,
        legal_name: "Euro Textiles",
        email: `${w.tag}@example.test`,
      });
      const container = (number: string, over: Record<string, unknown>) =>
        insert("containers", { company_id: w.companyId, supplier_id: supplier, container_number: number, ...over });
      await container("MSCU0000001", { import_date: "2026-03-01", eta: "2026-04-02", transporter: "Trans SA" });
      await container("TCLU0000002", { import_date: "2026-02-01", status: "OFFLOADED" });

      const all = await askReport(w.companyId, "container_list");
      expect(all.result.title).toBe("Container List");
      expect(all.rows.map((row) => row[0])).toEqual(["MSCU0000001", "TCLU0000002"]);
      expect(all.rows[0]).toEqual(expect.arrayContaining(["2026-03-01", "2026-04-02", "Trans SA"]));
      expect(all.rows[1]).toEqual(expect.arrayContaining(["2026-02-01", "—"]));
      const offloaded = await askReport(w.companyId, "container_list", { containerStatus: "offload" });
      expect(offloaded.result.title).toBe("Containers — offload");
      expect(offloaded.rows.map((row) => row[0])).toEqual(["TCLU0000002"]);
    }));

  it("sums completed counter sales of every article and nothing when there were none", () =>
    withReportWorld(async (w) => {
      const none = await askReport(w.companyId, "pos_sales_summary");
      expect(none.result).toMatchObject({ title: "POS Sales Summary", noData: true });
      expect(none.stats).toMatchObject({ "Total Transactions": "0", "Grand Total Revenue": "0.00" });
      const insert = rowInserter(w.one);
      const sale = await insert("factory_pos_sales", {
        company_id: w.companyId,
        sale_number: `${w.tag}S`,
        tx_date: "2026-03-01",
        status: "COMPLETED",
        total_amount: 30,
      });
      for (const [product, amount] of [
        ["Rags", 20],
        ["Shoes", 10],
      ] as const)
        await insert("factory_pos_sale_items", {
          company_id: w.companyId,
          sale_id: sale,
          product_name: product,
          quantity: 1,
          total_amount: amount,
        });
      const sold = await askReport(w.companyId, "pos_sales_summary");
      expect(sold.stats["Grand Total Revenue"]).toBe("30.00");
      expect(sold.rows.map((row) => [row[0], row[1], row[3]])).toEqual([
        ["Rags", "—", "20.00"],
        ["Shoes", "—", "10.00"],
      ]);
    }));

  it("does not know an unknown question", () =>
    withReportWorld(async (w) => {
      await expect(askReport(w.companyId, "horoscope")).rejects.toThrow("No report for horoscope");
    }));
});
