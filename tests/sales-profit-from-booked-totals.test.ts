/**
 * Sale profit is the posted sale total minus the booked cost, never the cached
 * sales_items.profit column, which drifted on historical rows (the MALI HMD
 * case: revenue 339,200.81, booked COGS 303,022.84, cached profit 36,178.05,
 * 0.08 too high). One drifted line is seeded in a rolled-back company and
 * read back through every surface that reports sale profit: the Stock
 * In/Sales report, both voucher entry views, and the assistant's item sales,
 * business summary and ERP context.
 */
import { describe, expect, it, vi } from "vitest";

import { businessToday } from "../server/lib/dateUtils";
import { getSalesForItem, getBusinessSummary } from "../server/aiTools";
import { getERPContext } from "../server/chat/erpContext";
import { getStockInSalesReport } from "../server/services/reports/stockInSalesReportService";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const REVENUE = "339200.81";
const BOOKED_COGS = "303022.84";
const CACHED_PROFIT = "36178.05";
const PROFIT = 36177.97;

async function driftedSale(w: FactoryWorld) {
  const today = businessToday();
  const itemId = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Mixed bales', 'PCS') RETURNING id`,
    [w.companyId, `${w.tag}MB`]
  );
  const voucherId = await w.one(
    `INSERT INTO vouchers (company_id, voucher_type, voucher_number, voucher_date, total_amount, location_id)
     VALUES ($1, 'Sales', $2, $3, $4, $5) RETURNING id`,
    [w.companyId, `${w.tag}-SAL`, today, REVENUE, w.locationId]
  );
  await w.q(
    `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, cost_price, total_sales, total_cost, profit)
     VALUES ($1, $2, 1, $3, $4, $3, $4, $5)`,
    [voucherId, itemId, REVENUE, BOOKED_COGS, CACHED_PROFIT]
  );
  return { itemId, voucherId, today };
}

describe("sale profit from posted sale and booked cost totals", () => {
  it("reports MALI-style drifted lines at sale minus cost on every surface", () =>
    withFactoryWorld(async (w) => {
      const { itemId, voucherId, today } = await driftedSale(w);

      const report = await getStockInSalesReport({
        companyId: w.companyId,
        startDate: today,
        endDate: today,
        grouping: "monthly",
        profitFilter: "all",
        locationIds: [],
        stockGroupIds: [],
      } as Parameters<typeof getStockInSalesReport>[0]);
      expect(JSON.stringify(report)).toContain(`"costProfit":${PROFIT}`);
      expect(JSON.stringify(report)).not.toContain("36178.05");

      for (const url of [
        `/api/vouchers/${voucherId}/view-entries`,
        `/api/global/transactions/${voucherId}/view-entries`,
      ]) {
        const res = await w.agent.get(url);
        expect(res.status, `${url}: ${res.text}`).toBe(200);
        const body = JSON.stringify(res.body);
        expect(body, url).toMatch(/"profit":"?36177\.97/);
        expect(body, url).not.toContain("36178.05");
      }

      expect((await getSalesForItem(w.companyId, itemId))[0]).toMatchObject({ profit: "36177.97" });
      const summary = await getBusinessSummary(w.companyId);
      expect(summary.today.profit).toBe("36177.97");
      expect(summary.thisMonth.profit).toBe("36177.97");
      expect(summary.topItemsThisMonth[0]).toMatchObject({ profit: "36177.97" });
      const context = await getERPContext(w.companyId);
      expect(context.recentSalesHistory.find((sale) => sale.voucherNumber === `${w.tag}-SAL`)?.profit).toBe(PROFIT);
    }));

  it("counts a sale made after midnight in the assistant's figures for that day and month", async () => {
    // 00:30 on 1 February in Beirut, still 31 January in UTC.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-31T22:30:00Z") });
    try {
      await withFactoryWorld(async (w) => {
        expect((await driftedSale(w)).today).toBe("2027-02-01");
        const summary = await getBusinessSummary(w.companyId);
        expect([summary.today.profit, summary.thisMonth.profit]).toEqual(["36177.97", "36177.97"]);
        expect(summary.today.date).toBe("2027-02-01");
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
