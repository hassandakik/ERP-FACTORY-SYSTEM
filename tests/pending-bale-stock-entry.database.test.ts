/** Pending (FIN) bales through the real routes: saved outside stock, listed, then finalized into REF bales. */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const PATH = "/api/factory/stock-entry/pending";

async function seedProduct({ one, companyId }: FactoryWorld) {
  return one(
    `INSERT INTO factory_bale_products (company_id, code, article_code, name, production_price)
     VALUES ($1, 'PEND-A', 'PEND-A', 'Pending shirts', 25) RETURNING id`,
    [companyId]
  );
}

const inStock = async ({ q, companyId }: FactoryWorld) =>
  (await q<{ n: number }>("SELECT COUNT(*)::int AS n FROM factory_bales WHERE company_id=$1", [companyId]))[0].n;

describe("pending bales", () => {
  it("wait outside stock until finalized, once, with the mixed cart's other line entered at once", () =>
    withFactoryWorld(async (world) => {
      const { agent, locationId } = world;
      const productId = await seedProduct(world);
      const line = { productId, weightPerBaleKg: "40" };
      const body = {
        pending: true,
        pendingRequestId: randomUUID(),
        erpLocationId: locationId,
        items: [
          { ...line, qty: 2, pending: true },
          { ...line, qty: 1, pending: false },
        ],
      };
      const saved = await agent.post(PATH).send(body);
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.pendingBales).toHaveLength(2);
      expect(saved.body.bales).toHaveLength(1);
      expect(await inStock(world)).toBe(1);
      // The same entry sent again adds nothing.
      expect((await agent.post(PATH).send(body)).status).toBe(400);

      const listed = await agent.get(PATH);
      expect(listed.body.map((row: { referenceNumber: string }) => row.referenceNumber.slice(0, 3))).toEqual([
        "FIN",
        "FIN",
      ]);

      const pendingIds = listed.body.map((row: { id: number }) => row.id);
      const finalized = await agent.post(PATH).send({ pendingIds });
      expect(finalized.status, finalized.text).toBe(200);
      expect(finalized.body.batches[0].bales).toHaveLength(2);
      expect(finalized.body.batches[0].totalWeight).toBe(80);
      expect(await inStock(world)).toBe(3);
      const [stock] = await world.q<{ quantity: string }>(
        `SELECT i.quantity FROM inventory i JOIN stock_items s ON s.id=i.stock_item_id
         WHERE s.company_id=$1 AND s.code='PEND-A' AND i.location_id=$2`,
        [world.companyId, locationId]
      );
      expect(Number(stock.quantity)).toBe(3);
      expect((await agent.get(PATH)).body).toEqual([]);
      expect((await agent.post(PATH).send({ pendingIds })).status).toBe(400);
    }));

  it("answer a refused entry with its own status and reason", () =>
    withFactoryWorld(async ({ agent, locationId }) => {
      const send = async (path: string, body: object) => {
        const reply = await agent.post(path).send(body);
        return [reply.status, reply.body];
      };
      const pending = { pending: true, pendingRequestId: randomUUID() };
      const empty = { erpLocationId: locationId, items: [] };
      const items = [{ productId: 1, qty: 1 }];
      expect(await send(PATH, { ...pending, ...empty })).toEqual([400, { message: "items array is required" }]);
      expect(await send("/api/factory/stock-entry", empty)).toEqual([400, { message: "items array is required" }]);
      expect(await send("/api/factory/stock-entry", { items })).toEqual([400, { message: "Location is required" }]);
      expect(await send("/api/factory/stock-entry", { items, erpLocationId: 2147483000 })).toEqual([
        400,
        { message: "Location not found" },
      ]);
    }));
});
