/**
 * The tables protected by migration 0112, used through their real routes while
 * PostgreSQL enforces row security.
 *
 * Every world logs in as usual, then the transaction switches to erp_app, the
 * restricted runtime role: a route that reads or writes one of these tables
 * without the company scope of its request fails here with SQLSTATE 22023, and
 * a scope of the wrong company hides the rows it needs.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const asRuntimeRole = async (w: FactoryWorld) => {
  await w.q("SET LOCAL ROLE erp_app");
  const [row] = await w.q<{ role: string }>("SELECT current_user AS role");
  expect(row.role).toBe("erp_app");
};

/** Reads as the table owner, whom ENABLE'd policies do not bind. */
const asOwner = async <T>(w: FactoryWorld, work: () => Promise<T>): Promise<T> => {
  await w.q("RESET ROLE");
  try {
    return await work();
  } finally {
    await w.q("SET LOCAL ROLE erp_app");
  }
};

const otherCompany = (w: FactoryWorld) =>
  w.one(`INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'factory') RETURNING id`, [
    `${w.tag}X`,
  ]);

describe("routes over the 0112 tables as the restricted runtime role", () => {
  it("keeps bale product categories working for their own company only", () =>
    withFactoryWorld(async (w) => {
      const other = await otherCompany(w);
      const foreign = await w.one(
        `INSERT INTO bale_product_categories (company_id, name) VALUES ($1, 'Foreign') RETURNING id`,
        [other]
      );
      await asRuntimeRole(w);
      const created = await w.agent.post("/api/bale-product-categories").send({ name: "Denim" });
      expect(created.status, created.text).toBeLessThan(300);
      const listed = await w.agent.get("/api/bale-product-categories");
      expect(listed.body.map((row: { name: string }) => row.name)).toEqual(["Denim"]);
      const id = created.body.id;
      expect((await w.agent.patch(`/api/bale-product-categories/${id}`).send({ name: "Jeans" })).status).toBe(200);
      expect((await w.agent.patch(`/api/bale-product-categories/${foreign}`).send({ name: "Taken" })).status).toBe(404);
      expect((await w.agent.delete(`/api/bale-product-categories/${id}`)).status).toBeLessThan(300);
      const left = await asOwner(w, () =>
        w.q("SELECT name FROM bale_product_categories WHERE company_id = ANY($1::int[])", [[w.companyId, other]])
      );
      expect(left).toEqual([{ name: "Foreign" }]);
    }));

  it("creates, lists, opens and completes a pressing batch", () =>
    withFactoryWorld(async (w) => {
      const productId = await w.one(
        `INSERT INTO bale_products (company_id, code, name) VALUES ($1, 'P1', 'Shirts') RETURNING id`,
        [w.companyId]
      );
      const mixBatchId = await w.one(
        `INSERT INTO mix_batches (company_id, batch_code, total_weight_kg, cost_per_kg, total_cost) VALUES ($1, $2, 100, 2, 200) RETURNING id`,
        [w.companyId, `${w.tag}M`]
      );
      const foreign = await w.one(
        `INSERT INTO pressing_batches (company_id, product_id, expected_count, status) VALUES ($1, $2, 1, 'PENDING') RETURNING id`,
        [await otherCompany(w), productId]
      );
      await asRuntimeRole(w);
      const created = await w.agent
        .post("/api/production-bales/create-batch")
        .send({ mode: "pressing", productId, quantity: 1, weightPerBale: 25 });
      expect(created.status, created.text).toBeLessThan(300);
      const batches = await w.agent.get("/api/pressing-batches");
      expect(batches.body).toHaveLength(1);
      const batchId = batches.body[0].batch.id;
      expect((await w.agent.get(`/api/pressing-batches/${batchId}`)).status).toBe(200);
      expect((await w.agent.get(`/api/pressing-batches/${foreign}`)).status).toBe(404);

      const finalized = await w.agent.post("/api/production-bales/finalize").send({
        pressingBatchId: batchId,
        locationId: w.locationId,
        mixBatchId,
        scannedBaleIds: batches.body[0].bales.map((bale: { id: number }) => bale.id),
      });
      expect(finalized.status, finalized.text).toBe(200);
      const [stored] = await asOwner(w, () =>
        w.q<{ status: string }>("SELECT status FROM pressing_batches WHERE id = $1", [batchId])
      );
      expect(stored.status).toBe("FINALIZED");
    }));

  it("records, lists and removes daily and ground scans", () =>
    withFactoryWorld(async (w) => {
      const reference = `${w.tag}-B1`;
      await w.q(
        `INSERT INTO factory_bales (company_id, reference_number, bale_code, weight_kg, status, stock_entry_date)
         VALUES ($1, $2, $2, 30, 'IN_STOCK', '2026-03-01')`,
        [w.companyId, reference]
      );
      const other = await otherCompany(w);
      await w.q(
        `INSERT INTO factory_daily_bale_scans (company_id, scan_date, reference_number) VALUES ($1, '2026-03-01', 'FOREIGN')`,
        [String(other)]
      );
      await w.q(`INSERT INTO factory_ground_scan_items (company_id, reference_number) VALUES ($1, 'FOREIGN')`, [
        String(other),
      ]);
      await asRuntimeRole(w);

      const scans = "/api/factory/daily-bale-scans";
      const daily = await w.agent.post(scans).send({ referenceNumber: reference, scanDate: "2026-03-01" });
      expect(daily.status, daily.text).toBe(201);
      const again = await w.agent.post(scans).send({ referenceNumber: reference, scanDate: "2026-03-01" });
      expect(again.status).toBe(409);
      const read = await w.agent.get(scans).query({ date: "2026-03-01" });
      expect(read.status, read.text).toBe(200);
      expect(read.text).toContain(reference);
      expect(read.text).not.toContain("FOREIGN");

      const ground = "/api/factory/ground-scan-items";
      const scanned = await w.agent.post(ground).send({ referenceNumber: reference });
      expect(scanned.status, scanned.text).toBe(201);
      expect((await w.agent.post(`${ground}/bulk`).send({ items: [{ refCode: "LABEL" }] })).body.inserted).toBe(1);
      const list = await w.agent.get(ground);
      expect(list.body.map((row: { reference_number: string }) => row.reference_number).sort()).toEqual(
        [reference, "LABEL"].sort()
      );
      expect((await w.agent.delete(ground)).status).toBeLessThan(300);
      expect((await w.agent.delete(`${scans}/${daily.body.id}`)).status).toBe(200);
      const left = await asOwner(w, () =>
        w.q(
          `SELECT reference_number FROM factory_daily_bale_scans WHERE company_id = ANY($1::text[])
           UNION ALL SELECT reference_number FROM factory_ground_scan_items WHERE company_id = ANY($1::text[])`,
          [[String(w.companyId), String(other)]]
        )
      );
      expect(left).toEqual([{ reference_number: "FOREIGN" }, { reference_number: "FOREIGN" }]);
    }));

  it("reads and changes Supplier Partner grants inside the company", () =>
    withFactoryWorld(
      async (w) => {
        const normal = await w.agentFor("Manager");
        const [{ user_id: userId }] = await w.q<{ user_id: string }>(
          "SELECT user_id FROM user_company_roles WHERE company_id = $1 AND role = 'Manager'",
          [w.companyId]
        );
        await asRuntimeRole(w);
        expect((await normal.get("/api/sp/aliases")).status).toBe(200);
        const denied = await w.agent
          .put(`/api/sp/permissions/${userId}/sp_view`)
          .send({ enabled: false, confirmation: "CHANGE SP PERMISSION", reason: "No longer needed" });
        expect(denied.status, denied.text).toBe(200);
        expect((await w.agent.get("/api/sp/permissions")).body.grants).toMatchObject([
          { userId, permission: "sp_view", enabled: false },
        ]);
        expect((await normal.get("/api/sp/aliases")).status).toBe(403);
      },
      { companyType: "supplier_partner" }
    ));
});
