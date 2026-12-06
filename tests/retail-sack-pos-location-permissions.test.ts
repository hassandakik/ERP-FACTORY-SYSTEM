import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { retailSackPosFixture } from "./helpers/retailSackPosFixture";

const pos = "/api/pos/retail";

describe("Retail POS location access for sack stock", () => {
  it("uses the current assignment for scans, checkout, sale history, refunds, cancellation and replay", () =>
    withFactoryWorld(async (w) => {
      const f = await retailSackPosFixture(w);
      const sack = await f.make("POS", "9", 9);
      await f.offload([sack]);
      const variantId = sack.batches[0].variantId;
      const [{ barcode }] = await w.q<{ barcode: string }>("SELECT barcode FROM retail_product_variants WHERE id=$1", [
        variantId,
      ]);
      await w.setRole("POS");
      const assign = (location: number | null) =>
        w.q("UPDATE user_company_roles SET assigned_location_id=$3 WHERE user_id=$1 AND company_id=$2", [
          w.userId,
          w.companyId,
          location,
        ]);
      await assign(f.mainId);
      const scanner = pos + "/barcodes/" + encodeURIComponent(barcode);
      const items = [{ variantId, quantity: 1 }];
      for (const endpoint of [scanner, pos + "/items", pos + "/sales"]) {
        expect((await w.agent.get(endpoint).query({ locationId: w.locationId })).status, endpoint).toBe(403);
        expect((await w.agent.get(endpoint).query({ locationId: f.mainId })).status, endpoint).toBe(200);
      }
      expect((await w.agent.post(pos + "/cart-preview").send({ locationId: w.locationId, items })).status).toBe(403);
      expect((await w.agent.post(pos + "/cart-preview").send({ locationId: f.mainId, items })).status).toBe(200);
      expect((await f.sell("unassigned", variantId, 1, w.locationId)).status).toBe(403);
      const sold = await f.sell("assigned", variantId, 4);
      expect(sold.status, sold.text).toBe(201);
      const sale = sold.body.sale;
      const salePath = pos + "/sales/" + sale.id;
      const itemId = sale.items[0].id;
      const customerId = await w.one(
        "INSERT INTO customers(company_id,code,legal_name) VALUES($1,$2,'Sack buyer') RETURNING id",
        [w.companyId, w.tag + "POS"]
      );
      await w.q("UPDATE retail_pos_sales SET customer_id=$2 WHERE id=$1", [sale.id, customerId]);
      const makeReturn = (locationId: number) => ({
        locationId,
        items: [{ saleItemId: itemId, quantity: 1, restock: true }],
        idempotencyKey: w.tag + "-ret",
      });
      const cancel = (locationId: number) => ({ locationId, idempotencyKey: w.tag + "-cancel" });
      const exchange = (locationId: number) => ({
        locationId,
        idempotencyKey: w.tag + "-exchange",
        saleId: sale.id,
        returnItems: makeReturn(locationId).items,
        newItems: items,
      });
      expect((await w.agent.post(salePath + "/returns").send(makeReturn(w.locationId))).status).toBe(403);
      expect((await w.agent.post(salePath + "/cancel").send(cancel(w.locationId))).status).toBe(403);
      expect((await w.agent.post(pos + "/exchanges").send(exchange(w.locationId))).status).toBe(403);
      const refunded = await w.agent.post(salePath + "/returns").send(makeReturn(f.mainId));
      expect(refunded.status, refunded.text).toBe(201);
      expect(refunded.body).not.toHaveProperty("costValue");
      expect(refunded.body).not.toHaveProperty("stockValue");
      const exchanged = await w.agent.post(pos + "/exchanges").send(exchange(f.mainId));
      expect(exchanged.status, exchanged.text).toBe(201);
      const canceled = await w.agent.post(salePath + "/cancel").send(cancel(f.mainId));
      expect(canceled.status, canceled.text).toBe(201);
      expect(canceled.body).not.toHaveProperty("restoredCost");
      expect((await w.agent.post(salePath + "/cancel").send(cancel(f.mainId))).status).toBe(200);
      expect((await w.agent.post(pos + "/exchanges").send(exchange(f.mainId))).status).toBe(200);

      await assign(w.locationId);
      const history = await w.agent.get(pos + "/sales/search").query({ receipt: String(sale.id) });
      expect(history.status).toBe(200);
      expect(history.body).toEqual([]);
      const customers = await w.agent.get(pos + "/customers/" + customerId + "/history");
      expect(customers.status).toBe(200);
      expect(customers.body.sales).toEqual([]);
      const csv = await w.agent.get(pos + "/sales/export.csv").query({ receipt: String(sale.id) });
      expect(csv.status).toBe(200);
      expect(csv.text.trim().split(/\r?\n/)).toHaveLength(1);
      expect((await w.agent.post(salePath + "/customer").send({ customerId })).status).toBe(403);
      const lookup = await w.agent.get(scanner).query({ locationId: w.locationId });
      expect(lookup.status).toBe(200);
      expect(lookup.body.otherLocations).toEqual([]);
      for (const [url, body] of [
        [salePath + "/cancel", cancel(w.locationId)],
        [pos + "/exchanges", exchange(w.locationId)],
      ] as const) {
        const different = await w.agent.post(url).send(body);
        expect(different.status).toBe(400);
        expect(different.body).not.toHaveProperty("sale");
      }
      // Earlier POS memberships can use user_locations without a primary location.
      await assign(null);
      await w.q("DELETE FROM user_locations WHERE user_id=$1 AND company_id=$2 AND location_id=$3", [
        w.userId,
        w.companyId,
        w.locationId,
      ]);
      expect((await w.agent.get(scanner).query({ locationId: f.mainId })).status).toBe(200);
      expect((await w.agent.get(scanner).query({ locationId: w.locationId })).status).toBe(403);
      await w.q("DELETE FROM user_locations WHERE user_id=$1 AND company_id=$2", [w.userId, w.companyId]);
      expect((await w.agent.get(pos + "/sales/search")).status).toBe(403);
    }));
});
