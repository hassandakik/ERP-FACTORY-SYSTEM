/** Factory profitability reads only what belongs to the listed bales and containers, and still counts all of it. */
import { expect, it } from "vitest";

import { registerFactoryProfitabilityRoutes } from "../server/routes/factory-intelligence/profitability";
import { db } from "../server/db";
import { captureRouteHandlers } from "./helpers/fakeRouteApp";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

/** The handler's answer; no Factory page opens this report, so it is called without the page access check. */
async function report(w: FactoryWorld, name: "bales" | "containers"): Promise<Record<string, unknown>[]> {
  const handlers = captureRouteHandlers((app) => registerFactoryProfitabilityRoutes(app, () => undefined, db));
  const handler = handlers.get(`GET /api/factory/profitability/${name}`);
  expect(handler).toBeDefined();
  return new Promise((resolve, reject) => {
    const res = { status: (code: number) => ({ json: () => reject(new Error(`status ${code}`)) }), json: resolve };
    void handler?.(
      { query: { from: "2026-03-01", to: "2026-03-31" }, session: { currentCompanyId: w.companyId } },
      res
    );
  });
}

async function container(w: FactoryWorld, supplierId: number, name: string, createdAt: string) {
  return w.one(
    `INSERT INTO factory_containers (company_id, supplier_id, container_number, created_at)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [w.companyId, supplierId, `${w.tag}-${name}`, createdAt]
  );
}

async function mixFrom(w: FactoryWorld, number: number, containerIds: number[]) {
  const mixId = await w.one(`INSERT INTO factory_mix_batches (company_id, batch_number) VALUES ($1, $2) RETURNING id`, [
    w.companyId,
    number,
  ]);
  for (const id of containerIds)
    await w.q(`INSERT INTO factory_mix_batch_sources (mix_batch_id, container_id) VALUES ($1, $2)`, [mixId, id]);
  return mixId;
}

async function bale(w: FactoryWorld, reference: string, mixId: number, weight: string) {
  return w.one(
    `INSERT INTO factory_bales (company_id, reference_number, mix_batch_id, weight_kg, total_cost, finalized_at)
     VALUES ($1, $2, $3, $4, 10, '2026-03-10') RETURNING id`,
    [w.companyId, `${w.tag}-${reference}`, mixId, weight]
  );
}

async function sell(w: FactoryWorld, customerId: number, lines: [baleId: number, price: string][]) {
  const orderId = await w.one(
    `INSERT INTO customer_orders (company_id, customer_id, order_date) VALUES ($1, $2, '2026-03-12') RETURNING id`,
    [w.companyId, customerId]
  );
  for (const [baleId, price] of lines)
    await w.q(
      `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, price_used, weight)
       VALUES ($1, $2, 'ref', $3, $4, 1)`,
      [orderId, baleId, w.locationId, price]
    );
}

it("reports each container's own cost and revenue and each bale's newest price", () =>
  withFactoryWorld(async (w) => {
    await w.q(`DELETE FROM factory_settings WHERE company_id = $1`, [w.companyId]);
    await w.q(`INSERT INTO factory_settings (company_id, labor_cost_per_kg, overhead_per_kg) VALUES ($1, 0.35, 0.1)`, [
      w.companyId,
    ]);
    const supplierId = await w.one(`INSERT INTO factory_suppliers (company_id, name) VALUES ($1, $2) RETURNING id`, [
      w.companyId,
      `${w.tag} supplier`,
    ]);
    const first = await container(w, supplierId, "A", "2026-03-05");
    const second = await container(w, supplierId, "B", "2026-03-06");
    const older = await container(w, supplierId, "OLD", "2025-01-01");
    const shared = await mixFrom(w, 1, [first, second]);
    const onlyFirst = await mixFrom(w, 2, [first]);
    const onlyOlder = await mixFrom(w, 3, [older]);
    await w.q(
      `INSERT INTO factory_raw_stock (company_id, container_id, received_kg, cost_per_kg) VALUES ($1, $2, 100, 0.5), ($1, $3, 40, 0.5)`,
      [w.companyId, first, second]
    );
    const twiceOrdered = await bale(w, "B1", shared, "20");
    const sold = await bale(w, "B2", onlyFirst, "10");
    const unsold = await bale(w, "B3", onlyFirst, "1.3");
    const other = await bale(w, "B4", onlyOlder, "50");
    const customerId = await w.one(
      `INSERT INTO customers (company_id, legal_name, code) VALUES ($1, $2::text, $2::text) RETURNING id`,
      [w.companyId, `${w.tag} customer`]
    );
    await sell(w, customerId, [[twiceOrdered, "70"]]);
    await sell(w, customerId, [
      [twiceOrdered, "90"],
      [sold, "60"],
      [other, "999"],
    ]);

    const containers = await report(w, "containers");
    // A: 50 raw + 31.3 kg x 0.45 = 64.085. B: 20 raw + 20 kg x 0.45 = 29.
    expect(new Map(containers.map((row) => [row.containerId, row]))).toEqual(
      new Map([
        [first, expect.objectContaining({ totalCost: 64.09, totalRevenue: 150, profit: 85.92, marginPct: 57.28 })],
        [second, expect.objectContaining({ totalCost: 29, totalRevenue: 90, profit: 61, marginPct: 67.78 })],
      ])
    );

    const bales = await report(w, "bales");
    const byId = new Map(bales.map((row) => [row.baleId, row]));
    expect(byId.get(twiceOrdered)).toMatchObject({ totalCost: 19, freightAllocated: 0, salePrice: 90, profit: 71 });
    expect(byId.get(unsold)).toMatchObject({ weightKg: 1.3, laborCost: 0.46, salePrice: null, profit: null });
    expect(byId.size).toBe(4);
  }));
