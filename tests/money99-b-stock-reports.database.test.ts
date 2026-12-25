/** What the stock movement reports count as in, out and sold, and the filters they refuse. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { DAY, failStatements, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, ok } from "./helpers/routeReplies";

afterEach(() => vi.restoreAllMocks());

const erp = (work: (w: FactoryWorld) => Promise<void>) => withFactoryWorld(work, { companyType: "erp" });

/** One item received twice, returned, sold, produced and consumed, a different month for each. */
async function yearOfStock(w: FactoryWorld) {
  const s = await stockRows(w);
  const shirts = await s.item("Shirts");
  const receive = async (offloaded_at: string, additional_cost_per_bale: string) => {
    const supplier_id = await s.supplier();
    const container_id = await s.container({ supplier_id });
    const po_id = await s.insert("purchase_orders", {
      company_id: w.companyId,
      container_id,
      supplier_id,
      po_number: `PO-${offloaded_at}`,
    });
    await s.insert("po_line_items", {
      po_id,
      stock_item_id: shirts,
      item_name: "Shirts",
      quantity: "10",
      rate: "4",
      line_total: "40",
    });
    return s.insert("container_offloads", {
      container_id,
      location_id: w.locationId,
      total_bales: "10",
      offloaded_at,
      additional_cost_per_bale,
    });
  };
  const offload_id = await receive("2026-01-10", "1");
  await s.insert("container_offload_items", {
    offload_id,
    stock_item_id: shirts,
    quantity: "10",
    rate: "4.7",
    total_value: "47",
  });
  await receive("2026-02-10", "0.5");
  for (const [type, day] of [
    ["Credit Note", "2026-03-10"],
    ["Debit Note", "2026-04-10"],
  ])
    await s.insert("credit_note_items", {
      voucher_id: await s.voucher(type, { voucher_date: day }),
      location_id: w.locationId,
      stock_item_id: shirts,
      quantity: "2",
      rate: "9",
      total_value: "18",
      inventory_cost: "5",
    });
  await s.adjustment("Production", { item: shirts, quantity: "3", rate: "5", total: "15" }, { voucher_date: DAY });
  await s.adjustment(
    "Consumption",
    { item: shirts, quantity: "-4", rate: "5", total: "20" },
    { voucher_date: "2026-06-04" }
  );
  return { ...s, shirts };
}

const EXPECTED = [
  { month: 1, inwardQty: 10, inwardValue: 47, outwardQty: 0, outwardValue: 0 },
  { month: 2, inwardQty: 10, inwardValue: 45, outwardQty: 0, outwardValue: 0 },
  { month: 3, inwardQty: 2, inwardValue: 10, outwardQty: 0, outwardValue: 0 },
  { month: 4, inwardQty: 0, inwardValue: 0, outwardQty: 2, outwardValue: 10 },
  { month: 5, inwardQty: 3, inwardValue: 15, outwardQty: 0, outwardValue: 0 },
  { month: 6, inwardQty: 0, inwardValue: 0, outwardQty: 4, outwardValue: 20 },
];

const completeHistory = (companyId: number) =>
  new URLSearchParams({
    history: "complete",
    historyCompanyId: String(companyId),
    startDate: "2026-01-01",
    endDate: "2026-12-31",
  });

describe("stock by month", () => {
  it("an item's months count receipts at landed cost once, returns, notes and adjustments", () =>
    erp(async (w) => {
      const s = await yearOfStock(w);
      const report = await ok(w, "get", `/api/stock-items/${s.shirts}/monthly-summary?year=2026`);
      expect(report.monthlyData.slice(0, 6)).toMatchObject(EXPECTED);
      expect(report.grandTotal).toMatchObject({
        inwardQty: 25,
        inwardValue: 117,
        outwardQty: 6,
        outwardValue: 30,
        closingQty: 19,
        closingValue: 87,
      });
    }));

  it("the same movements are shown for the location they happened at and not for another", () =>
    erp(async (w) => {
      const s = await yearOfStock(w);
      const months = async (location: number) =>
        (await ok(w, "get", `/api/locations/${location}/stock-items/${s.shirts}/monthly-summary?year=2026`))
          .monthlyData;
      expect((await months(w.locationId)).slice(0, 6)).toMatchObject(EXPECTED);
      const elsewhere: { inwardQty: number; outwardQty: number }[] = await months(await s.place("Shop"));
      expect(elsewhere.every((month) => month.inwardQty === 0 && month.outwardQty === 0)).toBe(true);
    }));
});

describe("inventory movement report", () => {
  it("refuses filters that are repeated, not positive or out of order", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Shirts");
      const url = `/api/inventory/movement?stockItemId=${item}`;
      const drill = `/api/inventory/movement/drill?stockItemId=${item}`;
      const location = "locationId must be a single positive integer";
      await expectReplies(w, [
        ["get", `${url}&locationId=1&locationId=2`, null, 400, location],
        ["get", `${url}&startDate=${DAY}&startDate=${DAY}`, null, 400, "startDate must be a single YYYY-MM-DD value"],
        ["get", `${url}&endDate=${DAY}&endDate=${DAY}`, null, 400, "endDate must be a single YYYY-MM-DD value"],
        ["get", `${url}&locationId=0`, null, 400, location],
        ["get", `${url}&startDate=${DAY}&endDate=2026-05-03`, null, 400, "Invalid inventory movement date range"],
        ["get", `${drill}&year=2026&month=5&locationId=1&locationId=2`, null, 400, location],
        ["get", `${drill}&year=1999&month=5`, null, 400, "year must be a valid four-digit year"],
        ["get", `${drill}&year=2026&month=13`, null, 400, "month must be between 1 and 12"],
        ["get", `${drill}&year=2026&month=5&locationId=-1`, null, 400, location],
        ["get", `${drill}&year=2026&month=5&startDate=May`, null, 400, "Invalid inventory movement date range"],
      ]);
      const recover = failStatements(w, /inventory_value_movements/i);
      await expectReplies(w, [
        ["get", url, null, 500],
        ["get", `${drill}&year=2026&month=5`, null, 500],
      ]);
      recover();
    }));
});

describe("stock in and sales detail", () => {
  const url = "/api/reports/stock-in-sales/detail";

  it("the complete history lists every stock-in, sale and adjustment row with its count", () =>
    erp(async (w) => {
      const s = await yearOfStock(w);
      const query = completeHistory(w.companyId);
      const page = await ok(w, "get", `${url}?${query}`);
      const sections = page.items.map((item: { section: string }) => item.section);
      const count = (name: string) => sections.filter((section: string) => section === name).length;
      expect(page.metadata.counts).toEqual({
        stockIn: count("stockIn"),
        stockOut: count("stockOut"),
        adjustments: count("adjustments"),
      });
      expect(count("stockIn")).toBeGreaterThan(0);
      expect(count("adjustments")).toBeGreaterThan(0);
      const names = page.items.map((item: { row: { stockItemId?: number } }) => item.row.stockItemId);
      expect(new Set(names.filter(Boolean))).toEqual(new Set([s.shirts]));
    }));

  it("someone tied to one location cannot read another, and a fault is not shown as an empty report", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const shop = await s.place("Shop");
      const seller = await w.agentFor("Manager");
      await w.q("UPDATE user_company_roles SET assigned_location_id = $1 WHERE company_id = $2 AND role = 'Manager'", [
        w.locationId,
        w.companyId,
      ]);
      const query = completeHistory(w.companyId);
      const refused = await seller.get(`${url}?${query}&locationIds=${shop}`);
      expect(refused.status, refused.text).toBe(403);
      expect(refused.body.message).toBe("Stock-flow location is outside your assigned scope");
      const recover = failStatements(w, /sales_items/i);
      await expectReplies(w, [
        [
          "get",
          `${url}?startDate=2026-01-01&endDate=2026-12-31`,
          null,
          500,
          "Failed to load stock in and sales details",
        ],
      ]);
      recover();
    }));
});
