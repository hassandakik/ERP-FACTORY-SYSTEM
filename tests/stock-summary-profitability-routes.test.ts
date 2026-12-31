/**
 * The Stock Summary & Profitability routes against PostgreSQL in rolled-back
 * transactions: filters, company and location rights, factory history that is
 * not recorded, and the figures of a small ERP company.
 */
import { describe, expect, it } from "vitest";
import type { FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { denySalesReport, erpWorld, secondCompany } from "./helpers/itemMarketFixture";
import { item } from "./helpers/voucherReadFixture";

const REPORT = "/api/reports/stock-summary-profitability";
const PERIOD = { startDate: "2026-12-01", endDate: "2026-12-31" };

const get = (w: FactoryWorld, query: Record<string, unknown> = {}) =>
  w.agent.get(REPORT).query({ ...PERIOD, ...query });
const locationOf = async (w: FactoryWorld, companyId: number) =>
  (await w.q<{ id: number }>(`SELECT id FROM locations WHERE company_id = $1`, [companyId]))[0].id;

describe("GET /api/reports/stock-summary-profitability", () => {
  it("refuses missing, impossible and reversed dates", async () => {
    await erpWorld(async (w) => {
      expect((await w.agent.get(REPORT)).body.code).toBe("STOCK_REPORT_FILTERS_INVALID");
      expect((await get(w, { startDate: "2026-02-30" })).status).toBe(400);
      expect((await get(w, { startDate: "2027-01-01" })).body.code).toBe("STOCK_REPORT_DATES_REVERSED");
      expect((await get(w, { companyIds: "1,abc" })).status).toBe(400);
    });
  });

  it("adds up stock and profit of the active company, never cached", async () => {
    await erpWorld(async (w) => {
      const coat = await item(w, "Coat");
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
         VALUES ($1, $2, $3, 4, 25, 100)`,
        [w.companyId, w.locationId, coat]
      );
      const res = await get(w);
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"]).toBe("private, no-store");
      expect(res.body.companies).toMatchObject([{ companyId: w.companyId, available: true, source: "erp" }]);
      expect(res.body.totals).toMatchObject({ opening: { value: "100" }, closing: { value: "100" } });
      expect(res.body.groups[0].items).toMatchObject([{ itemId: coat, name: "Coat" }]);
      const none = await get(w, { search: "no such item" });
      expect(none.body.groups).toEqual([]);
      expect(none.body.groupOptions).toHaveLength(1);
    });
  });

  it("offers and reads only the companies where the user may see the figures", async () => {
    await erpWorld(async (w) => {
      const owned = await secondCompany(w, "Owner");
      const terminal = await secondCompany(w, "POS");
      const manager = await secondCompany(w, "Manager");
      await denySalesReport(w, manager, "Manager");
      const stranger = await secondCompany(w, null);
      const options = await w.agent.get(`${REPORT}/options`);
      const ids = options.body.companies.map((company: { companyId: number }) => company.companyId);
      expect(ids.sort()).toEqual([w.companyId, owned].sort());
      for (const denied of [terminal, manager, stranger]) {
        const res = await get(w, { companyIds: `${w.companyId},${denied}` });
        expect([res.status, res.body.code]).toEqual([403, "STOCK_REPORT_COMPANY_DENIED"]);
      }
      const both = await get(w, { companyIds: `${w.companyId},${owned}` });
      expect(both.body.companies.map((company: { companyId: number }) => company.companyId)).toEqual([
        w.companyId,
        owned,
      ]);
    });
  });

  it("refuses a location of a company that was not chosen", async () => {
    await erpWorld(async (w) => {
      const other = await secondCompany(w, "Owner");
      const location = await locationOf(w, other);
      expect((await get(w, { locationIds: location })).body.code).toBe("STOCK_REPORT_LOCATION_DENIED");
      expect((await get(w, { companyIds: other, locationIds: location })).status).toBe(200);
    });
  });

  it("refuses a user whose cost and profit figures are hidden", async () => {
    await erpWorld(async (w) => {
      await w.setRole("Manager");
      await w.q(`UPDATE users SET hidden_erp_cost_fields = '{sales_profit_cost}' WHERE id = $1`, [w.userId]);
      expect((await get(w)).body.code).toBe("STOCK_REPORT_COMPANY_DENIED");
    });
  });

  it("says from when a factory can be reported instead of showing zeros", async () => {
    await erpWorld(async (w) => {
      const factory = await secondCompany(w, "Owner", "factory");
      const res = await get(w, { companyIds: factory, startDate: "2020-01-01" });
      expect(res.body.companies).toMatchObject([
        { available: false, unavailableReason: "history-not-recorded", source: "factory" },
      ]);
      expect(res.body.status).toBe("incomplete");
    });
  });
});
