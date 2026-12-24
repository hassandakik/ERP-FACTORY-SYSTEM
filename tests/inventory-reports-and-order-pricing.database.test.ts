/** Stock history costs, location summary, country activity, Kwacha sales, stock mixing, and order prices taken from agreements. */
import { describe, expect, it } from "vitest";
import { loadingWithBales } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { item, ledger, nextSeq } from "./helpers/voucherReadFixture";

const DAY = "2026-05-04";
const MISSING = 2_147_481_900;

async function erp(w: FactoryWorld) {
  await w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
}
const stock = (w: FactoryWorld, itemId: number, quantity: string, rate: string, locationId = w.locationId) =>
  w.q(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4::numeric, $5::numeric, $4::numeric * $5::numeric)`,
    [w.companyId, locationId, itemId, quantity, rate]
  );
async function sale(w: FactoryWorld, itemId: number, extra: { currency?: string; rate?: string; total?: string } = {}) {
  const voucherId = await w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, location_id, currency, exchange_rate)
     VALUES ($1, $2, 'Sales', $3, $4, $5, $6, $7) RETURNING id`,
    [
      w.companyId,
      `${w.tag}-S${nextSeq()}`,
      DAY,
      extra.total ?? "30",
      w.locationId,
      extra.currency ?? "USD",
      extra.rate ?? null,
    ]
  );
  await w.q(
    `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, cost_price, total_sales, total_cost, profit)
     VALUES ($1, $2, 3, 10, 4, 30, 12, 18)`,
    [voucherId, itemId]
  );
  return voucherId;
}

describe("a stock item's history at one location", () => {
  it("shows costs to managers and hides every cost from cashiers", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const itemId = await item(w, "Item");
      await stock(w, itemId, "7", "4");
      await sale(w, itemId);
      const base = (location: number | string, stockItem: number | string) =>
        `/api/locations/${location}/stock-items/${stockItem}`;
      const own = `${base(w.locationId, itemId)}/monthly-summary`;
      const full = await w.agent.get(own);
      expect(full.status, full.text).toBe(200);
      expect(full.text).toMatch(/"[a-z]+Value":"?[1-9]/i);
      expect((await w.agent.get(`${base(MISSING, itemId)}/monthly-summary`)).status).toBe(404);
      expect((await w.agent.get(`${base(w.locationId, "x")}/monthly-summary`)).status).toBe(400);

      const trusted = await w.agentFor("POS");
      const cashier = await w.agentFor("POS");
      await w.q(
        `INSERT INTO user_locations (user_id, location_id, company_id)
         SELECT user_id, $2, company_id FROM user_company_roles WHERE company_id = $1 AND role = 'POS'`,
        [w.companyId, w.locationId]
      );
      // The fixture grants every named permission; a cashier normally has none.
      expect((await trusted.get(own)).text).toBe(full.text);
      await w.q(`DELETE FROM user_security_permissions WHERE company_id = $1 AND permission = 'inventory.cost.view'`, [
        w.companyId,
      ]);
      const seen = await cashier.get(own);
      expect(seen.status, seen.text).toBe(200);
      expect(seen.body.costVisible).toBe(false);
      expect(seen.body.stockItem).not.toHaveProperty("openingRate");
      const costs = [
        ...seen.text.matchAll(
          /"(?:totalValue|averageRate|value|rate|totalCost|openingValue|closingValue|closingRate|outwardRate|outwardValue)":("?[-\d.]+)/g
        ),
      ].map((m) => m[1]);
      expect(costs.filter((value) => Number(value.replace('"', "")) !== 0)).toEqual([]);
      const elsewhere = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Far shop') RETURNING id`,
        [w.companyId, `${w.tag}F`]
      );
      expect((await cashier.get(`${base(elsewhere, itemId)}/monthly-summary`)).status).toBe(403);
    }));
});

describe("location summary", () => {
  it("adds items with and without a group per location", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const group = await w.one(
        `INSERT INTO stock_groups (company_id, name, code) VALUES ($1, 'Shoes', $2) RETURNING id`,
        [w.companyId, `${w.tag}G`]
      );
      const [grouped, loose, empty] = [await item(w, "Item"), await item(w, "Item"), await item(w, "Item")];
      await w.q(`UPDATE stock_items SET stock_group_id = CASE WHEN id = $1 THEN $2::int END WHERE id = ANY($3)`, [
        grouped,
        group,
        [grouped, loose, empty],
      ]);
      const second = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Second') RETURNING id`,
        [w.companyId, `${w.tag}2`]
      );
      await stock(w, grouped, "10", "2");
      await stock(w, loose, "5", "8");
      const get = (locationIds?: string) =>
        w.agent.get("/api/location-summary").query({ companyId: w.companyId, locationIds, profile: "zeroes" });
      expect((await get()).body).toEqual({ stockGroups: [], grandTotals: {} });
      const { body } = await get(`${w.locationId},${second}`);
      expect(body.stockGroups).toHaveLength(2);
      expect(body.grandTotals[w.locationId]).toMatchObject({ quantity: 15, value: 60, rate: 4 });
      expect(body.grandTotals[second]).toMatchObject({ quantity: 0, value: 0 });
    }));
});

describe("country activity", () => {
  it("lists what each company offloaded and imported per day", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const supplier = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Shipper', '') RETURNING id`,
        [w.companyId, `${w.tag}SP`]
      );
      const container = await w.one(
        `INSERT INTO containers (company_id, container_number, import_date, supplier_id, shop_name, created_at) VALUES ($1, $2, $3, $4, 'Shop 1', $3::date) RETURNING id`,
        [w.companyId, `${w.tag}C1`, DAY, supplier]
      );
      await w.q(
        `INSERT INTO container_offloads (container_id, location_id, total_bales, additional_cost_per_bale, offloaded_at) VALUES ($1, $2, 50, 0, $3)`,
        [container, w.locationId, `${DAY} 10:00`]
      );
      const { body } = await w.agent
        .get("/api/stats/country-activity")
        .query({ startDate: "2026-05-03", endDate: "2026-05-05" });
      expect(body.dateSeries).toEqual(["2026-05-05", "2026-05-04", "2026-05-03"]);
      const own = body.companies.find((row: { id: number }) => row.id === w.companyId);
      expect(own).toMatchObject({ totalOffloads: 1, totalPurchases: 1 });
      expect(JSON.stringify(own)).toContain(`${w.tag}SP`);
    }));
});

describe("sales and stock reconciliation reports", () => {
  it("add the Kwacha prices of a Kwacha sale and leave dollar sales alone", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const itemId = await item(w, "Item");
      const zmw = await sale(w, itemId, { currency: "ZMW", rate: "25" });
      const usd = await sale(w, itemId);
      const { body } = await w.agent
        .get("/api/sales-report")
        .query({ companyId: w.companyId, startDate: DAY, endDate: DAY });
      const row = (id: number) => body.find((entry: { voucherId: number }) => entry.voucherId === id);
      expect(row(zmw)).toMatchObject({ nativeZmwUnitPrice: "250.00" });
      expect(row(usd).nativeZmwUnitPrice).toBeUndefined();
    }));

  it("report the profit or loss of stock mixing for a period beside the expenses", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      await ledger(w, "Fuel", "Indirect Expense");
      const get = (query: object) =>
        w.agent.get("/api/reports/net-profit-statement/indirect-expenses").query({ includeStockMixing: "1", ...query });
      const res = await get({ startDate: "2026-05-01", endDate: "2026-05-31" });
      expect(res.status, res.text).toBe(200);
      expect(res.body).toHaveProperty("stockMixing");
    }));

  it("reconcile inventory only for the company the page shows", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const get = (query: object) =>
        w.agent.get("/api/stats/net-profit").query({ inventoryReconciliation: "1", ...query });
      expect((await get({ expectedCompany: "1" })).status).toBe(409);
      expect((await get({ expectedCompany: w.companyId, day: "soon" })).status).toBe(400);
      expect((await get({ expectedCompany: w.companyId, day: DAY })).status).toBe(200);
    }));
});

describe("prices of a loading taken from the customer's agreement", () => {
  it("replaces per-bale prices, keeps per-kg ones and counts what has no agreement", () =>
    withFactoryWorld(async (w) => {
      const loading = await loadingWithBales(w, ["10.00", "11.00", "12.00"], "LOADING");
      const url = `/api/factory/customer-orders/${loading.orderId}/apply-proforma-prices`;
      const apply = (body: object = { source: "saved-agreed" }) => w.agent.post(url).send(body);
      const codes = ["AG-1", "KG-1", "NO-1"];
      const rows = await w.q<{ id: number }>(`SELECT id FROM customer_order_bales WHERE order_id = $1 ORDER BY id`, [
        loading.orderId,
      ]);
      for (const [i, row] of rows.entries())
        await w.q(`UPDATE customer_order_bales SET article_code = $2 WHERE id = $1`, [row.id, codes[i]]);
      const [{ customer_id: customer }] = await w.q<{ customer_id: number }>(
        `SELECT customer_id FROM customer_orders WHERE id = $1`,
        [loading.orderId]
      );
      const proforma = await w.one(
        `INSERT INTO customer_proformas (company_id, customer_id, name) VALUES ($1, $2, 'Agreed') RETURNING id`,
        [w.companyId, customer]
      );
      await w.q(
        `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, price_per_bale, pricing_mode, price_per_kg)
         VALUES ($1, 'KG-1', 'Kilos', 0, 'per_kg', 1.5)`,
        [proforma]
      );
      await w.q(`UPDATE customer_orders SET destination = NULL, proforma_id_used = $2 WHERE id = $1`, [
        loading.orderId,
        proforma,
      ]);
      expect((await apply({ source: "saved-agreed", proformaId: proforma })).body.message).toBe(
        "Choose one price source"
      );
      expect((await apply()).body.message).toContain("Save a destination");
      await w.q(`UPDATE customer_proformas SET destination = 'LUSAKA' WHERE id = $1`, [proforma]);
      for (const code of codes.slice(0, 2)) {
        await w.q(`INSERT INTO factory_bale_products (company_id, code, article_code, name) VALUES ($1, $2, $2, $2)`, [
          w.companyId,
          code,
        ]);
        await w.q(
          `INSERT INTO customer_destination_price_lists (company_id, customer_id, destination, article_code, price_per_bale) VALUES ($1, $2, 'LUSAKA', $3, 14.5)`,
          [w.companyId, customer, code]
        );
      }
      const done = await apply();
      expect(done.status, done.text).toBe(200);
      expect(done.body).toMatchObject({ retainedPerKg: 1, unmatched: 1 });
      const prices = await w.q(`SELECT price_used FROM customer_order_bales WHERE order_id = $1 ORDER BY id`, [
        loading.orderId,
      ]);
      expect(prices.map((row) => row.price_used)).toEqual(["14.50", "11.00", "12.00"]);
      await w.q(`UPDATE customer_orders SET status = 'FINALIZED' WHERE id = $1`, [loading.orderId]);
      expect((await apply()).status).toBeGreaterThanOrEqual(400);
    }));
});
