/**
 * Bandwidth Phase 2 over HTTP: Factory lists page in the database and report
 * the total in pagination headers; worker lists are compact (no photo) unless
 * worker management asks for the full profile; Daily Scan reads only rows
 * after a cursor so the client can apply deltas.
 */
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());

const DAY = "2026-11-20";

async function customer(w: FactoryWorld) {
  return w.one(`INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Paged Buyer') RETURNING id`, [
    w.companyId,
    `${w.tag}C`,
  ]);
}

describe("Factory list pagination and payload profiles", () => {
  it("pages compact workers in SQL and keeps photos for the full management profile", () =>
    withFactoryWorld(async (w) => {
      for (const name of ["Ali", "Bassam", "Chadi"]) {
        await w.q(`INSERT INTO factory_workers (company_id, full_name, photo_url) VALUES ($1, $2, $3)`, [
          w.companyId,
          `${w.tag} ${name}`,
          `/photos/${name}.jpg`,
        ]);
      }
      const page = await w.agent.get("/api/factory/workers").query({ profile: "summary", pageSize: 2, page: 2 });
      expect(page.status, page.text).toBe(200);
      expect(page.headers["x-total-count"]).toBe("3");
      expect(page.headers["x-total-pages"]).toBe("2");
      expect(page.body.map((worker: { fullName: string }) => worker.fullName)).toEqual([`${w.tag} Chadi`]);
      expect(page.body[0]).toHaveProperty("pendingAdvanceBalance");
      expect(page.body[0]).not.toHaveProperty("photoUrl");

      const compact = await w.agent.get("/api/factory/workers");
      expect(compact.body).toHaveLength(3);
      expect(compact.body[0]).not.toHaveProperty("photoUrl");

      const full = await w.agent.get("/api/factory/workers").query({ profile: "full" });
      expect(full.body.map((worker: { photoUrl: string }) => worker.photoUrl)).toEqual([
        "/photos/Ali.jpg",
        "/photos/Bassam.jpg",
        "/photos/Chadi.jpg",
      ]);
    }));

  it("reads Daily Scan rows after a cursor and pages them", () =>
    withFactoryWorld(async (w) => {
      const ids: number[] = [];
      for (const ref of ["A", "B", "C"]) {
        ids.push(
          await w.one(
            `INSERT INTO factory_daily_bale_scans (company_id, scan_date, reference_number) VALUES ($1, $2, $3) RETURNING id`,
            [w.companyId, DAY, `${w.tag}${ref}`]
          )
        );
      }
      const delta = await w.agent.get("/api/factory/daily-bale-scans").query({ date: DAY, afterId: ids[0] });
      expect(delta.status, delta.text).toBe(200);
      expect(delta.body.map((row: { id: number }) => row.id)).toEqual(ids.slice(1));
      expect(delta.headers["x-total-count"]).toBe("2");

      const first = await w.agent.get("/api/factory/daily-bale-scans").query({ date: DAY, pageSize: 1 });
      expect(first.body.map((row: { id: number }) => row.id)).toEqual([ids[0]]);
      expect(first.headers["x-total-count"]).toBe("3");
    }));

  it("pages customer orders and shipping-container rows in SQL", () =>
    withFactoryWorld(async (w) => {
      const customerId = await customer(w);
      for (const day of ["2026-11-01", "2026-11-02", "2026-11-03"]) {
        const order = await w.one(
          `INSERT INTO customer_orders (company_id, customer_id, order_date, invoice_number) VALUES ($1, $2, $3, $4) RETURNING id`,
          [w.companyId, customerId, day, `${w.tag}-${day}`]
        );
        await w.q(
          `INSERT INTO factory_shipping_container_rows (company_id, customer_order_id, order_date) VALUES ($1, $2, $3)`,
          [w.companyId, order, day]
        );
      }
      const orders = await w.agent.get("/api/factory/customer-orders").query({ page: 1, pageSize: 2 });
      expect(orders.status, orders.text).toBe(200);
      expect(orders.body).toHaveLength(2);
      expect(orders.headers["x-total-count"]).toBe("3");

      const rows = await w.agent.get("/api/factory/shipping-container-rows").query({ pageSize: 2, page: 2 });
      expect(rows.status, rows.text).toBe(200);
      expect(rows.body).toHaveLength(1);
      expect(rows.headers["x-total-count"]).toBe("3");
    }));
});
