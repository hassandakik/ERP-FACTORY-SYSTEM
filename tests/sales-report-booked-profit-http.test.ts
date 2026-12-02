/**
 * Every Sales Report path reports booked profit as recorded sales minus
 * recorded COGS, never the cached sales_items.profit column (which drifted
 * historically, e.g. the MALI/HMD 0.08 gap): the grouped summary, the
 * all-company summary and comparison, the raw all-company rows behind the
 * export, and the legacy /api/reports/sales report. Over HTTP in a
 * rolled-back world.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("Sales Report booked profit", () => {
  it("uses sales minus COGS on every path, ignoring a drifted cached profit", () =>
    withFactoryWorld(async (w) => {
      const item = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, 'Drift Shirt', 'PCS') RETURNING id`,
        [w.companyId, `${w.tag}DS`]
      );
      const voucher = await w.one(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, location_id)
         VALUES ($1, $2, 'Sales', '2026-03-01', 10, $3) RETURNING id`,
        [w.companyId, `${w.tag}DV`, w.locationId]
      );
      // Sold for 10 at a recorded cost of 4; the cached profit says 999.
      await w.q(
        `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, total_sales, cost_price, total_cost, profit)
         VALUES ($1, $2, 1, 10, 10, 4, 4, 999)`,
        [voucher, item]
      );
      const range = { startDate: "2026-01-01", endDate: "2026-12-31" };
      const get = async (path: string) => {
        const res = await w.agent.get(path).query(range);
        expect(res.status, `${path}: ${res.text}`).toBe(200);
        return res.body;
      };

      expect((await get("/api/sales-report/summary")).totals.costProfit).toBe(6);
      expect((await get("/api/dashboard/sales-report-all/summary")).totals.costProfit).toBe(6);
      expect(Number((await get("/api/dashboard/sales-report-comparison"))[0].costProfit)).toBe(6);
      expect(Number((await get("/api/dashboard/sales-report-all"))[0].costProfit)).toBe(6);
      const legacy = await get("/api/reports/sales");
      expect(Number(legacy.items[0].profit)).toBe(6);
      expect(legacy.summary.totalProfit).toBe(6);
    }));
});
