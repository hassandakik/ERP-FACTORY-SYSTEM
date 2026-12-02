/**
 * A soft-deleted or cancelled loading still holds rows in
 * customer_order_bales. Those rows must not consume a proforma's capacity: the
 * proforma-wide capacity counts only live loadings, a scan and both bulk-import
 * modes use the full per-loading quantity and then stop, and a soft-deleted
 * proforma has no capacity at all.
 * Exercised over HTTP in a rolled-back world.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

let seq = 0;

async function customer(w: FactoryWorld) {
  return w.one(`INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Capacity Buyer') RETURNING id`, [
    w.companyId,
    `${w.tag}C${++seq}`,
  ]);
}

async function bale(w: FactoryWorld) {
  const reference = `${w.tag}B${++seq}`;
  const id = await w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, article_code, product_name, weight_kg,
       status, erp_location_id, created_at)
     VALUES ($1, $2, $2, 'ART-A', 'Rags', 20, 'IN_STOCK', $3, now() + ($4 || ' seconds')::interval) RETURNING id`,
    [w.companyId, reference, w.locationId, String(seq)]
  );
  return { id, reference };
}

/** Proforma with ART-A x 2, a live loading, and removed loadings that still hold ART-A bales. */
async function scenario(w: FactoryWorld, options: { liveSiblingBales?: number } = {}) {
  const customerId = await customer(w);
  const proformaId = await w.one(
    `INSERT INTO customer_proformas (company_id, customer_id, name, is_active) VALUES ($1, $2, 'PF', true) RETURNING id`,
    [w.companyId, customerId]
  );
  await w.q(
    `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, quantity, price_per_bale)
     VALUES ($1, 'ART-A', 'Rags', 2, 10)`,
    [proformaId]
  );
  const loading = (status: string, deleted = false) =>
    w.one(
      `INSERT INTO customer_orders (company_id, customer_id, order_date, status, proforma_id_used, location_id, deleted_at)
       VALUES ($1, $2, '2026-06-01', $3, $4, $5, CASE WHEN $6::boolean THEN now() END) RETURNING id`,
      [w.companyId, customerId, status, proformaId, w.locationId, deleted]
    );
  const hold = async (orderId: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const held = await bale(w);
      await w.q(
        `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, weight, price_used, article_code)
         VALUES ($1, $2, $3, $4, 20, 10, 'ART-A')`,
        [orderId, held.id, held.reference, w.locationId]
      );
    }
  };
  const live = await loading("LOADING");
  await hold(await loading("LOADING", true), 2);
  await hold(await loading("CANCELLED"), 2);
  if (options.liveSiblingBales) await hold(await loading("LOADING"), options.liveSiblingBales);
  return { proformaId, live };
}

// Without a current loading the read is the proforma-wide total across its loadings.
const capacityOf = (w: FactoryWorld, proformaId: number) =>
  w.agent.get(`/api/factory/customer-proformas/${proformaId}/capacity`);

describe("proforma capacity ignores removed loadings", () => {
  it("counts only live loadings in the proforma-wide capacity, and a removed proforma has none", () =>
    withFactoryWorld(async (w) => {
      const { proformaId } = await scenario(w, { liveSiblingBales: 1 });
      const res = await capacityOf(w, proformaId);
      expect(res.status, res.text).toBe(200);
      expect(res.body.articles).toEqual([
        expect.objectContaining({ normalizedArticleCode: "art-a", requestedQty: 2, remainingQty: 1 }),
      ]);

      await w.q(`UPDATE customer_proformas SET deleted_at = now() WHERE id = $1`, [proformaId]);
      expect((await capacityOf(w, proformaId)).status).toBe(404);
    }));

  it("lets a scan use the capacity removed loadings still hold, then asks before overloading", () =>
    withFactoryWorld(async (w) => {
      const { live } = await scenario(w);
      const scan = (reference: string) =>
        w.agent
          .post(`/api/factory/customer-orders/${live}/bales`)
          .send({ scanCode: reference, locationId: w.locationId });
      for (let i = 0; i < 2; i++) {
        const res = await scan((await bale(w)).reference);
        expect(res.status, res.text).toBe(200);
      }
      const over = await scan((await bale(w)).reference);
      expect(over.status).toBe(400);
      expect(over.body).toMatchObject({ confirmationType: "overload", capacity: { consumedQty: 2, requestedQty: 2 } });
    }));

  it("lets both bulk-import modes use that capacity and stops at the proforma quantity", () =>
    withFactoryWorld(async (w) => {
      const url = (orderId: number) => `/api/factory/customer-orders/${orderId}/bales/bulk-import`;
      const byReference = await scenario(w);
      const refs = [await bale(w), await bale(w), await bale(w)].map((b) => b.reference);
      const res = await w.agent.post(url(byReference.live)).send({ locationId: w.locationId, refNumbers: refs });
      expect(res.status, res.text).toBe(200);
      expect(res.body.added).toBe(2);
      expect(res.body.notFoundRefs).toEqual([refs[2]]);

      const byArticle = await scenario(w);
      for (let i = 0; i < 3; i++) await bale(w);
      const items = await w.agent
        .post(url(byArticle.live))
        .send({ locationId: w.locationId, items: [{ articleCode: "ART-A", qty: 5 }] });
      expect(items.status, items.text).toBe(200);
      expect(items.body.added).toBe(2);
    }));
});
