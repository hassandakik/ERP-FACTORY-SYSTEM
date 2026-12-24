/** What the assistant answers about containers, purchases, stock and notes. */
import { describe, expect, it } from "vitest";
import { askReport } from "./helpers/chatReport";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

async function trade(w: ReportWorld) {
  const insert = rowInserter(w.one);
  const supplier = await insert("suppliers", {
    company_id: w.companyId,
    code: w.tag,
    legal_name: "Euro Textiles",
    email: `${w.tag}@example.test`,
  });
  const customer = await insert("customers", { company_id: w.companyId, code: w.tag, legal_name: "Big Buyer" });
  const item = await insert("stock_items", { company_id: w.companyId, code: "CR1", name: "Cream", uom: "KG" });
  const container = (number: string, over: Record<string, unknown> = {}) =>
    insert("containers", {
      company_id: w.companyId,
      supplier_id: supplier,
      container_number: number,
      import_date: "2026-03-01",
      grand_total: 600,
      ...over,
    });
  return { insert, supplier, customer, item, container };
}

const missing = (summary: string) => expect.objectContaining({ summary });

describe("container questions", () => {
  it("answers where a container is and what happened to it", () =>
    withReportWorld(async (w) => {
      const { insert, container } = await trade(w);
      const id = await container("MSCU1234567", {
        eta: "2026-04-02",
        transporter: "Trans SA",
        tracking_last_status: "GATE_IN",
        tracking_last_location: "Beira",
        tracking_last_description: "Arrived at port",
      });
      await container("TCLU7654321", { status: "OFFLOADED", offload_date: "2026-05-05" });
      const ask = (type: string, params: Record<string, unknown>, userMessage = "") =>
        askReport(w.companyId, type, params, { userMessage });

      expect((await ask("container_status", {}, "where is MSCU1234567 now")).stats).toEqual({
        "Container #": "MSCU1234567",
        Status: "OTW",
        "Import Date": "2026-03-01",
        ETA: "2026-04-02",
        "Offload Date": "Not yet offloaded",
        Transporter: "Trans SA",
        "Tracking Status": "GATE_IN",
        "Last Location": "Beira",
        "Last Update": "Arrived at port",
      });
      const done = await ask("container_status", { containerNumber: "tclu765" });
      expect(done.stats).toMatchObject({
        Status: "OFFLOADED",
        "Offload Date": "2026-05-05",
        ETA: "—",
        Transporter: "—",
      });
      expect((await ask("container_status", {})).result).toEqual(
        missing("Please specify a container number (e.g. ABCU1234567).")
      );
      expect((await ask("container_status", { containerNumber: "NONE" })).result).toEqual(
        missing("Container not found.")
      );

      const quiet = await ask("container_tracking", { entityName: "TCLU" });
      expect(quiet.result).toMatchObject({ noData: true, subtitle: "0 event(s)" });
      expect(quiet.stats).toMatchObject({ ETA: "—", Transporter: "—", "Last Location": "—" });
      await insert("container_tracking_events", {
        container_id: id,
        event_time: "2026-03-20T10:00:00Z",
        event_status: "SAILED",
        event_location: "Genoa",
        event_description: "Left port",
      });
      await insert("container_tracking_events", { container_id: id, event_time: "2026-03-10T10:00:00Z" });
      const tracked = await ask("container_tracking", { containerNumber: "MSCU" });
      expect(tracked.result.subtitle).toBe("Latest: Arrived at port");
      expect(tracked.rows.map((row) => row.slice(1))).toEqual([
        ["SAILED", "Genoa", "Left port", "parcelsapp"],
        ["—", "—", "", "parcelsapp"],
      ]);
      expect((await ask("container_tracking", {})).result).toEqual(missing("Please specify a container number."));
      expect((await ask("container_tracking", { entityName: "NONE" })).result).toEqual(
        missing('No container found matching "NONE".')
      );
    }));

  it("lists the containers still expected and leaves out the ones already received", () =>
    withReportWorld(async (w) => {
      const { container } = await trade(w);
      const [{ soon }] = await w.q<{ soon: string }>("SELECT (CURRENT_DATE+5)::text AS soon");
      await container("LATE0000001", { eta: "2026-01-05", transporter: "Trans SA", tracking_location: "Beira" });
      await container("SOON0000002", { eta: soon });
      await container("DONE0000003", { eta: "2026-01-04", status: "OFFLOADED", offload_date: "2026-01-06" });
      await container("NOETA000004");
      const { rows, result } = await askReport(w.companyId, "upcoming_arrivals", {}, { todayDate: new Date() });
      expect(rows).toEqual([
        ["LATE0000001", "OTW", "2026-01-05", "TODAY/OVERDUE", "Euro Textiles", "Trans SA", "Beira"],
        ["SOON0000002", "OTW", soon, "5d", "Euro Textiles", "—", "—"],
      ]);
      expect(result.subtitle).toBe("Next 30 days · 2 container(s) expected");
    }));

  it("shows profit, unpaid sales and offload lines of sold containers", () =>
    withReportWorld(async (w) => {
      const { insert, customer, item, container } = await trade(w);
      const sell = async (number: string, total: number, over: Record<string, unknown> = {}) => {
        const id = await container(number);
        await insert("container_sales", {
          company_id: w.companyId,
          container_id: id,
          customer_id: customer,
          sale_date: "2026-04-01",
          total_amount: total,
          commission: 50,
          container_cost: 600,
          ...over,
        });
        return id;
      };
      const none = await askReport(w.companyId, "container_profitability");
      expect(none).toMatchObject({ rows: [], result: { noData: true } });
      const id = await sell("AAAU0000001", 1000, {
        paid_amount: 400,
        payment_status: "PARTIAL",
        invoice_number: "INV-1",
      });
      await sell("BBBU0000002", 0, { sale_date: "2026-03-01" });
      await sell("CCCU0000003", 700, { sale_date: "2026-02-01", payment_status: "PAID" });
      expect((await askReport(w.companyId, "container_profitability")).rows).toEqual([
        [
          "AAAU0000001",
          "Euro Textiles",
          "Big Buyer",
          "USD",
          "600.00",
          "1000.00",
          "50.00",
          "350.00",
          "35.0%",
          "PARTIAL",
        ],
        ["BBBU0000002", "Euro Textiles", "Big Buyer", "USD", "600.00", "0.00", "50.00", "-650.00", "—", "PENDING"],
        ["CCCU0000003", "Euro Textiles", "Big Buyer", "USD", "600.00", "700.00", "50.00", "50.00", "7.1%", "PAID"],
        ["TOTAL", "", "", "", "1800.00", "1700.00", "", "-250.00", "-14.7%", ""],
      ]);
      const unpaid = await askReport(w.companyId, "pending_container_sales");
      expect(unpaid.stats).toEqual({ "Pending Sales": "2", "Total Outstanding": "600.00" });
      expect(unpaid.rows).toEqual([
        ["2026-03-01", "—", "BBBU0000002", "Big Buyer", "0.00", "0.00", "0.00", "PENDING", "USD"],
        ["2026-04-01", "INV-1", "AAAU0000001", "Big Buyer", "1000.00", "400.00", "600.00", "PARTIAL", "USD"],
      ]);

      const offload = await insert("container_offloads", {
        container_id: id,
        location_id: w.locationId,
        total_bales: 10,
        additional_cost_per_bale: 0,
      });
      await insert("container_offload_items", {
        offload_id: offload,
        stock_item_id: item,
        quantity: 10,
        rate: 60,
        total_value: 600,
      });
      const lines = await askReport(w.companyId, "container_offload_details", { containerNumber: "AAAU" });
      expect(lines.rows).toEqual([["Cream", "CR1", "Yard", "10.000 KG", "60.000", "600.00"]]);
      expect(lines.result).toMatchObject({
        title: "Offload Details: AAAU0000001",
        subtitle: "1 line(s) · Total value: 600.00",
      });
      const empty = await askReport(w.companyId, "container_offload_details", { entityName: "ZZZ" });
      expect(empty.result).toMatchObject({ title: "Offload Details: ZZZ", noData: true });
      expect((await askReport(w.companyId, "container_offload_details")).result).toEqual(
        missing("Please specify a container number.")
      );
    }));
});

describe("purchase, stock and note questions", () => {
  it("adds up what was bought from each supplier", () =>
    withReportWorld(async (w) => {
      const { insert, supplier, container } = await trade(w);
      const box = await container("AAAU0000001");
      for (const [number, total] of [
        ["A", 100],
        ["B", 50],
      ] as const)
        await insert("purchase_orders", {
          company_id: w.companyId,
          container_id: box,
          supplier_id: supplier,
          po_number: `${w.tag}${number}`,
          items_total: total,
          freight: 10,
          discount: 4,
          created_at: "2026-03-01",
        });
      const all = await askReport(w.companyId, "supplier_spend");
      expect(all.rows).toEqual([["Euro Textiles", "2", "150.00", "12.00", "162.00", "USD"]]);
      const none = await askReport(w.companyId, "supplier_spend", { entityName: "Other" });
      expect(none.result).toMatchObject({ title: "Supplier Spend: Other", noData: true });
    }));

  it("lists stock corrections, movements, returns and the stock of each place", () =>
    withReportWorld(async (w) => {
      const { insert, item } = await trade(w);
      const adjust = async (type: string, day: string, quantity: number, amount: number) => {
        const voucher = await w.voucher("Stock Adjustment", day);
        const adjustment = await insert("stock_adjustment_vouchers", {
          voucher_id: voucher,
          location_id: w.locationId,
          adjustment_type: type,
        });
        await insert("stock_adjustment_items", {
          adjustment_id: adjustment,
          stock_item_id: item,
          quantity,
          rate: 5,
          total_amount: amount,
        });
      };
      await adjust("Production", "2026-02-01", 4, 20);
      await adjust("Consumption", "2026-02-02", -2, -10);
      const all = await askReport(w.companyId, "stock_adjustments");
      expect(all.stats).toEqual({ "Total Entries": "2", "Production Value": "20.00", "Consumption Value": "-10.00" });
      const row = (day: string, type: string, quantity: string, amount: string) => [
        day,
        expect.any(String),
        type,
        "Yard",
        "Cream",
        quantity,
        amount,
      ];
      expect(all.rows).toEqual([
        row("2026-02-02", "Consumption", "2.000 KG", "10.00"),
        row("2026-02-01", "Production", "4.000 KG", "20.00"),
      ]);
      const made = await askReport(w.companyId, "stock_adjustments", { entityName: "production" });
      expect(made.result.title).toBe("Stock Adjustments — Production");
      expect(made.rows).toHaveLength(1);
      const used = await askReport(w.companyId, "stock_adjustments", { entityName: "consumed" });
      expect(used.rows).toEqual([row("2026-02-02", "Consumption", "2.000 KG", "10.00")]);

      expect((await askReport(w.companyId, "stock_movement", { entityName: "cream" })).rows).toEqual([
        ["2026-02-02", "Consumption", "Yard", "2.000 KG", "OUT"],
        ["2026-02-01", "Production", "Yard", "4.000 KG", "IN"],
      ]);
      expect((await askReport(w.companyId, "stock_movement")).result).toEqual(missing("Please specify an item name."));

      await insert("credit_note_items", {
        voucher_id: await w.voucher("Credit Note", "2026-03-03", { description: "Wet bales" }),
        stock_item_id: item,
        location_id: w.locationId,
        quantity: 3,
        rate: 5,
        total_value: 15,
      });
      const returned = await askReport(w.companyId, "credit_notes_summary");
      expect(returned.rows).toEqual([["2026-03-03", "Cream", "Yard", "3.000 KG", "5.000", "15.00", "Wet bales"]]);
      expect(returned.result.subtitle).toContain("Total returned: 15.00");
      await w.voucher("Debit Note", "2026-03-04", { total: 40, description: "Short delivery" });
      const debit = await askReport(w.companyId, "debit_note_summary");
      expect(debit.stats).toEqual({ "Debit Notes Issued": "1", "Total Amount": "40.00" });
      expect(debit.rows).toEqual([["2026-03-04", expect.any(String), "Short delivery", "40.00", "USD"]]);

      await insert("inventory", {
        company_id: w.companyId,
        location_id: w.locationId,
        stock_item_id: item,
        quantity: 7,
        total_value: 35,
      });
      const places = await askReport(w.companyId, "location_stock_summary");
      expect(places.rows).toEqual([
        ["Yard", "1", "7.000", "35.00"],
        ["GRAND TOTAL", "1", "—", "35.00"],
      ]);
      const nowhere = await askReport(w.companyId, "location_stock_summary", { locationName: "Moon" });
      expect(nowhere.result).toMatchObject({ title: "Stock Summary: Moon", noData: true });
    }));

  it("shows profit and margin of the articles sold", () =>
    withReportWorld(async (w) => {
      const { insert, item } = await trade(w);
      const gift = await insert("stock_items", { company_id: w.companyId, code: "G", name: "Gift", uom: "PCS" });
      const sell = async (stock: number, quantity: number, total: number, cost: number) =>
        insert("sales_items", {
          voucher_id: await w.voucher("Sales", "2026-03-05"),
          stock_item_id: stock,
          quantity,
          cost_price: 1,
          selling_price: 1,
          total_sales: total,
          total_cost: cost,
          profit: total - cost,
        });
      await sell(item, 2, 100, 60);
      await sell(item, 3, 100, 90);
      await sell(gift, 1, 0, 5);
      expect((await askReport(w.companyId, "sales_analysis")).rows).toEqual([
        ["Cream", "5.000 KG", "200.00", "150.00", "50.00", "25.0%"],
        ["Gift", "1.000 PCS", "0.00", "5.00", "-5.00", "—"],
        ["TOTAL", "6.000", "200.00", "155.00", "45.00", "22.5%"],
      ]);
      const one = await askReport(w.companyId, "sales_analysis", { entityName: "gift" });
      expect(one.result.title).toBe("Sales Analysis: gift");
      expect(one.rows.at(-1)).toEqual(["TOTAL", "1.000", "0.00", "5.00", "-5.00", "—"]);
    }));
});
