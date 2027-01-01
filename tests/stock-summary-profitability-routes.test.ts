/**
 * The Stock Summary & Profitability routes against PostgreSQL in rolled-back
 * transactions: filters, company and location rights, and the figures of a
 * small ERP company.
 */
import { describe, expect, it } from "vitest";
import type { FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { denySalesReport, erpWorld, secondCompany } from "./helpers/itemMarketFixture";
import { item } from "./helpers/voucherReadFixture";
import { readLineReferences } from "../server/services/reports/stock-summary-profitability/readLineReferences";
import type { DetailLine } from "../server/services/reports/stock-summary-profitability/reportDetail";
import { readGroupSales } from "../server/services/reports/stock-summary-profitability/readTradeBetweenCompanies";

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

  it("is for ERP companies only", async () => {
    await erpWorld(async (w) => {
      const others = [];
      for (const type of ["factory", "factory_v2", "retail", "supplier_partner", "properties"]) {
        others.push(await secondCompany(w, "Owner", type));
      }
      const options = await w.agent.get(`${REPORT}/options`);
      expect(options.body.companies).toMatchObject([{ companyId: w.companyId, companyType: "erp" }]);
      for (const other of others) {
        expect((await get(w, { companyIds: other })).body.code).toBe("STOCK_REPORT_COMPANY_DENIED");
      }
    });
  });

  it("stops at the company's own today and says when the period has not started", async () => {
    await erpWorld(async (w) => {
      const second = await secondCompany(w, "Owner");
      const later = await get(w, { endDate: "2099-01-31" });
      expect(later.body.companies).toMatchObject([{ available: true }]);
      const ids = `${w.companyId},${second}`;
      const future = await get(w, { companyIds: ids, startDate: "2099-01-01", endDate: "2099-01-31" });
      expect(future.status).toBe(200);
      const notStarted = { unavailableReason: "not-started", source: "erp" };
      expect(future.body.companies).toMatchObject([notStarted, notStarted]);
    });
  });
});

describe("GET /api/reports/stock-summary-profitability/detail", () => {
  const detail = (w: FactoryWorld, query: Record<string, unknown> = {}) =>
    w.agent.get(`${REPORT}/detail`).query({ ...PERIOD, ...query });

  it("lists the movements of an item with their voucher, equal to the report", async () => {
    await erpWorld(async (w) => {
      const coat = await item(w, "Coat");
      const [{ id }] = await w.q<{ id: number }>(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, location_id, total_amount)
         VALUES ($1, 'S-77', 'Sales', '2026-12-05', $2, 60) RETURNING id`,
        [w.companyId, w.locationId]
      );
      await w.q(
        `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, total_sales, cost_price, total_cost, profit)
         VALUES ($1, $2, 2, 30, 60, 25, 50, 10)`,
        [id, coat]
      );
      const report = await get(w);
      const [row] = report.body.groups[0].items;
      const res = await detail(w, { row: `item:${row.key}`, section: "profit", every: "month" });
      expect([res.status, res.headers["cache-control"]]).toEqual([200, "private, no-store"]);
      expect(res.body.totals).toEqual(row.totals);
      expect(res.body.lines).toMatchObject([
        { day: "2026-12-05", grossProfit: "10", references: [{ kind: "voucher", id, label: "S-77" }] },
      ]);
      expect(res.body.periods.map((period: { period: string }) => period.period)).toEqual(["2026-12"]);
    });
  });

  it("refuses a company the user may not see, also by naming its row", async () => {
    await erpWorld(async (w) => {
      const stranger = await secondCompany(w, null);
      expect((await detail(w, { companyIds: stranger })).body.code).toBe("STOCK_REPORT_COMPANY_DENIED");
      expect((await detail(w, { row: `company:${stranger}` })).body.code).toBe("STOCK_REPORT_ROW_NOT_FOUND");
      expect((await detail(w, { row: "nonsense" })).body.code).toBe("STOCK_REPORT_FILTERS_INVALID");
    });
  });

  it("names a document only for a line of the document's own company", async () => {
    await erpWorld(async (w) => {
      const stranger = await secondCompany(w, null);
      const [{ id }] = await w.q<{ id: number }>(
        `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, location_id, total_amount)
         VALUES ($1, 'S-78', 'Sales', '2026-12-05', $2, 60) RETURNING id`,
        [w.companyId, w.locationId]
      );
      const lineOf = (companyId: number) =>
        ({ companyId, companyName: "", line: { voucherId: id, sourceKey: `sale:${id}` } }) as DetailLine;
      const labels = async (line: DetailLine) => (await readLineReferences([line])).get(line)?.map((ref) => ref.label);
      expect(await labels(lineOf(w.companyId))).toEqual(["S-78"]);
      expect(await labels(lineOf(stranger))).toEqual([]);
    });
  });
});

describe("sales between chosen companies", () => {
  it("recognises a buyer by the container and by the company's own name", async () => {
    await erpWorld(async (w) => {
      const trader = await secondCompany(w, "Owner");
      const buyer = await secondCompany(w, "Owner");
      const [{ name }] = await w.q<{ name: string }>(`SELECT name FROM companies WHERE id = $1`, [buyer]);
      const customer = async (legalName: string) =>
        (
          await w.q<{ id: number }>(
            `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, $3) RETURNING id`,
            [w.companyId, `C-${legalName}`.slice(0, 40), legalName]
          )
        )[0].id;
      const [client, namesake] = [await customer("Some client"), await customer(` ${name.toLowerCase()} `)];
      const order = async (customerId: number, container: string | null) =>
        (
          await w.q<{ id: number }>(
            `INSERT INTO customer_orders (company_id, customer_id, order_date, container_number, status)
             VALUES ($1, $2, '2026-12-01', $3, 'FINALIZED') RETURNING id`,
            [w.companyId, customerId, container]
          )
        )[0].id;
      const supplier = (
        await w.q<{ id: number }>(
          `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, 'S-T', 'S-T', 's@example.test') RETURNING id`,
          [trader]
        )
      )[0].id;
      await w.q(
        `INSERT INTO containers (company_id, container_number, supplier_id, import_date)
         VALUES ($1, 'ABCU 1234567', $2, '2026-12-02')`,
        [trader, supplier]
      );
      const shipped = await order(client, "abcu1234567");
      const named = await order(namesake, null);
      const outside = await order(client, "ZZZU7654321");
      const { db } = await import("../server/db");
      const ids = [shipped, named, outside];
      const found = await db.transaction((tx) => readGroupSales(tx, w.companyId, ids, [w.companyId, trader, buyer]));
      expect([...found].map(([id, buyers]) => [id, [...buyers]]).sort()).toEqual(
        [
          [shipped, [trader]],
          [named, [buyer]],
        ].sort()
      );
      const alone = await db.transaction((tx) => readGroupSales(tx, w.companyId, ids, [w.companyId]));
      expect(alone.size).toBe(0);
    });
  });
});
