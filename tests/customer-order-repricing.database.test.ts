/** Repricing a loading, sending bales back to stock and restoring a cancelled loading, through the real routes. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { postedTrip, loadingWithBales } from "./helpers/dispatchFlowFixture";

const order = (id: number) => `/api/factory/customer-orders/${id}`;
const MISSING = 2_147_481_900;

async function proforma(w: FactoryWorld, customerId: number, lines: object[], destination: string | null = "Dubai") {
  const id = await w.one(
    `INSERT INTO customer_proformas (company_id, customer_id, destination, name)
     VALUES ($1, $2, $3, 'June prices') RETURNING id`,
    [w.companyId, customerId, destination]
  );
  for (const line of lines as { code: string; bale?: string; kg?: string }[])
    await w.q(
      `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, price_per_bale, price_per_kg, pricing_mode)
       VALUES ($1, $2, 'Mixed Rags', $3, $4, $5)`,
      [id, line.code, line.bale ?? "0", line.kg ?? null, line.kg ? "per_kg" : "per_bale"]
    );
  return id;
}
const link = (w: FactoryWorld, orderId: number, proformaId: number) =>
  w.q(`UPDATE customer_orders SET proforma_id_used = $2 WHERE id = $1`, [orderId, proformaId]);
const prices = async (w: FactoryWorld, orderId: number) =>
  (
    await w.q<{ price_used: string }>(`SELECT price_used FROM customer_order_bales WHERE order_id = $1 ORDER BY id`, [
      orderId,
    ])
  ).map((row) => Number(row.price_used));
const statusOf = async (w: FactoryWorld, baleId: number) =>
  (await w.q<{ status: string }>(`SELECT status FROM factory_bales WHERE id = $1`, [baleId]))[0]?.status;
const agree = (w: FactoryWorld, customerId: number, price: string, destination = "DUBAI") =>
  w.q(
    `INSERT INTO customer_destination_price_lists (company_id, customer_id, destination, article_code, price_per_bale)
     VALUES ($1, $2, $3, 'ART-A', $4)`,
    [w.companyId, customerId, destination, price]
  );

describe("applying a proforma's prices", () => {
  it("updates matching bales and the order total, and refuses what it cannot price", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId } = await loadingWithBales(w, ["10.00", "20.00"]);
      const url = `${order(orderId)}/apply-proforma-prices`;
      const refused = async (body: object, status: number, message: string | RegExp) => {
        const res = await w.agent.post(url).send(body);
        expect(res.status).toBe(status);
        expect(res.body.message).toMatch(message);
      };
      await refused({}, 400, "proformaId is required");
      await refused({ proformaId: MISSING }, 404, /not found/i);
      await refused({ proformaId: 1, source: "saved-agreed" }, 400, "Choose one price source");
      const empty = await proforma(w, customerId, []);
      await refused({ proformaId: empty }, 400, "no price lines");
      const missing = await w.agent.post(`${order(MISSING)}/apply-proforma-prices`).send({ proformaId: empty });
      expect(missing.status).toBe(404);

      const priced = await proforma(w, customerId, [{ code: " art-a ", bale: "20.00" }]);
      const res = await w.agent.post(url).send({ proformaId: priced });
      expect(res.status).toBe(200);
      expect(res.body.repriced).toBe(1);
      expect(Number(res.body.grandTotal)).toBe(40);
      expect(await prices(w, orderId)).toEqual([20, 20]);

      await w.q(`UPDATE customer_orders SET status = 'CANCELLED' WHERE id = $1`, [orderId]);
      await refused({ proformaId: priced }, 400, "Cannot reprice a cancelled order");
    }));

  it("applies the agreed prices of the loading's destination only", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId, bales } = await loadingWithBales(w, ["10.00", "0"]);
      const apply = () => w.agent.post(`${order(orderId)}/apply-proforma-prices`).send({ source: "saved-agreed" });
      const nowhere = await apply();
      expect(nowhere.status).toBe(400);
      expect(nowhere.body.message).toContain("Save a destination");

      await agree(w, customerId, "33.50");
      await agree(w, customerId, "99.00", "OMAN");
      await w.q(`UPDATE customer_order_bales SET article_code = 'NO-PRICE' WHERE id = $1`, [bales[1].orderBaleId]);
      await w.q(`UPDATE customer_orders SET destination = ' Dubai ' WHERE id = $1`, [orderId]);
      const res = await apply();
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ repriced: 1, unmatched: 1, retainedPerKg: 0 });
      expect(await prices(w, orderId)).toEqual([33.5, 0]);
      expect((await apply()).body.repriced).toBe(0);

      await w.q(`UPDATE customer_orders SET status = 'FINALIZED' WHERE id = $1`, [orderId]);
      expect((await apply()).body.message).toContain("before finalization");
    }));

  it("keeps the weight price of the linked proforma and takes its destination", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId } = await loadingWithBales(w, ["10.00"]);
      await agree(w, customerId, "33.50");
      const linked = await proforma(w, customerId, [{ code: "art-a", kg: "2.00" }]);
      await link(w, orderId, linked);
      const apply = () => w.agent.post(`${order(orderId)}/apply-proforma-prices`).send({ source: "saved-agreed" });
      expect((await apply()).body).toMatchObject({ repriced: 0, retainedPerKg: 1 });
      // An article added to this container only is priced per bale.
      await w.q(
        `INSERT INTO customer_order_extra_expected_lines (company_id, order_id, article_code, product_name, expected_qty, price_per_bale)
         VALUES ($1, $2, 'ART-A', 'Mixed Rags', 1, 10)`,
        [w.companyId, orderId]
      );
      expect((await apply()).body).toMatchObject({ retainedPerKg: 0 });
    }));

  it("sets one article's price, refusing amounts that are not a price", () =>
    withFactoryWorld(async (w) => {
      const { orderId } = await loadingWithBales(w, ["10.00", "10.00"]);
      const send = (body: object, id = orderId) => w.agent.patch(`${order(id)}/bales/reprice-article`).send(body);
      expect((await send({ articleCode: "ART-A" })).status).toBe(400);
      expect((await send({ articleCode: "ART-A", pricePerBale: "-1" })).body.message).toBe("Invalid price value");
      expect((await send({ articleCode: "ART-A", pricePerBale: 5 }, MISSING)).status).toBe(404);
      expect((await send({ articleCode: "ART-A", pricePerBale: "12.25" })).status).toBe(200);
      expect(await prices(w, orderId)).toEqual([12.25, 12.25]);
    }));
});

describe("repairing weight prices that were never applied", () => {
  it("prices only unpriced bales of open loadings, exactly, and once", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId, bales } = await loadingWithBales(w, ["0", "7.00", "0"]);
      await w.q(`UPDATE customer_order_bales SET weight = 0.5 WHERE id = $1`, [bales[0].orderBaleId]);
      await w.q(`UPDATE customer_order_bales SET article_code = 'OTHER' WHERE id = $1`, [bales[2].orderBaleId]);
      await link(w, orderId, await proforma(w, customerId, [{ code: "Art-A", kg: "4.35" }]));
      const perBale = await loadingWithBales(w, ["0"]);
      await link(w, perBale.orderId, await proforma(w, perBale.customerId, [{ code: "ART-A", bale: "5.00" }]));
      const repair = () => w.agent.post("/api/factory/repair-perkg-prices").send({});
      expect((await repair()).body).toEqual({
        ordersScanned: 2,
        balesRepaired: 1,
        changedOrderIds: [orderId],
        errors: [],
      });
      expect(await prices(w, orderId)).toEqual([2.18, 7, 0]);
      expect((await repair()).body).toMatchObject({ balesRepaired: 0, changedOrderIds: [] });
    }));
});

describe("returning a bale to stock", () => {
  const back = (w: FactoryWorld, id: number | string) =>
    w.agent.post(`/api/factory/bales/${id}/return-to-stock`).send({});

  it("takes it off the order, records who did it and lowers the total, but never empties the order", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00", "20.00"]);
      expect((await back(w, "x")).status).toBe(400);
      expect((await back(w, MISSING)).status).toBe(404);
      const res = await back(w, bales[0].baleId);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ orderId, orderStatus: "LOADING" });
      expect(Number(res.body.newGrandTotal)).toBe(20);
      expect(await statusOf(w, bales[0].baleId)).toBe("IN_STOCK");
      const [log] = await w.q(`SELECT * FROM customer_order_bale_removals WHERE order_id = $1`, [orderId]);
      expect(log).toMatchObject({ bale_id: bales[0].baleId, removed_by_username: w.username });

      const again = await back(w, bales[0].baleId);
      expect(again.body.message).toBe("Bale is IN_STOCK — it is not allocated to an order");
      expect((await back(w, bales[1].baleId)).body).toMatchObject({ isLastBale: true });
      expect(await statusOf(w, bales[1].baleId)).toBe("RESERVED_FOR_ORDER");
    }));

  it("frees a reserved bale that no order holds", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00"]);
      await w.q(`DELETE FROM customer_order_bales WHERE order_id = $1`, [orderId]);
      expect((await back(w, bales[0].baleId)).body).toMatchObject({ orderId: null });
      expect(await statusOf(w, bales[0].baleId)).toBe("IN_STOCK");
    }));
});

describe("cancelling and restoring a loading", () => {
  const restore = (w: FactoryWorld, id: number) => w.agent.post(`${order(id)}/restore-loading`).send({});
  const cancel = (w: FactoryWorld, id: number) => w.agent.post(`${order(id)}/cancel`).send({ txDate: "2026-06-03" });

  it("releases the bales, then reserves them again and removes the cancellation from the daybook", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00", "20.00"]);
      const daybook = () =>
        w.q(`SELECT description FROM factory_daybook_entries WHERE reference_id = $1 AND tx_type = 'ORDER_CANCELLED'`, [
          orderId,
        ]);
      expect((await restore(w, orderId)).body.message).toBe("Only CANCELLED orders can be restored");
      expect((await cancel(w, orderId)).body.status).toBe("CANCELLED");
      expect(await statusOf(w, bales[0].baleId)).toBe("IN_STOCK");
      expect(await daybook()).toEqual([{ description: "Order cancelled: Truck Customer, 2 bales released" }]);
      expect((await cancel(w, orderId)).status).toBe(400);

      expect((await restore(w, orderId)).body.message).toBe("This order was not a loading order");
      await w.q(`UPDATE customer_orders SET loading_started_at = now() WHERE id = $1`, [orderId]);
      expect((await restore(w, orderId)).body.status).toBe("LOADING");
      expect(await statusOf(w, bales[1].baleId)).toBe("RESERVED_FOR_ORDER");
      expect(await daybook()).toEqual([]);
      expect((await restore(w, MISSING)).status).toBe(404);
      expect((await cancel(w, MISSING)).status).toBe(404);
    }));

  it("refuses to restore a loading whose bale went onto another order, and names the bale", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId, bales } = await loadingWithBales(w, ["10.00", "20.00"]);
      await w.q(`UPDATE customer_orders SET loading_started_at = now() WHERE id = $1`, [orderId]);
      expect((await cancel(w, orderId)).status).toBe(200);
      const other = await w.one(
        `INSERT INTO customer_orders (company_id, customer_id, order_date, status)
         VALUES ($1, $2, '2026-06-04', 'LOADING') RETURNING id`,
        [w.companyId, customerId]
      );
      await w.q(
        `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, location_id, weight, article_code, bale_name, price_used)
         SELECT $1, bale_id, bale_reference, location_id, weight, article_code, bale_name, price_used
           FROM customer_order_bales WHERE order_id = $2 AND bale_id = $3`,
        [other, orderId, bales[1].baleId]
      );
      const res = await restore(w, orderId);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe(`Cannot restore: bale ${bales[1].reference} is already on order #${other}`);
      expect(await statusOf(w, bales[0].baleId)).toBe("IN_STOCK");
      expect(await w.q(`SELECT status FROM customer_orders WHERE id = $1`, [orderId])).toEqual([
        { status: "CANCELLED" },
      ]);

      expect((await cancel(w, other)).status).toBe(200);
      expect((await restore(w, orderId)).body.status).toBe("LOADING");
      expect(await statusOf(w, bales[1].baleId)).toBe("RESERVED_FOR_ORDER");
    }));

  it("detaches and archives the bales of a proforma loading, and refuses once it awaits verification", () =>
    withFactoryWorld(async (w) => {
      const { orderId, customerId, bales } = await loadingWithBales(w, ["10.00"]);
      await link(w, orderId, await proforma(w, customerId, [{ code: "ART-A", bale: "10.00" }]));
      await w.q(`UPDATE customer_orders SET status = 'PENDING_VERIFICATION' WHERE id = $1`, [orderId]);
      expect((await cancel(w, orderId)).body.message).toContain("cannot be cancelled");
      await w.q(`UPDATE customer_orders SET status = 'LOADING' WHERE id = $1`, [orderId]);
      expect((await cancel(w, orderId)).status).toBe(200);
      expect(await prices(w, orderId)).toEqual([]);
      const history = await w.q(`SELECT bale_id FROM customer_order_bales_history WHERE order_id = $1`, [orderId]);
      expect(history).toEqual([{ bale_id: bales[0].baleId }]);
    }));
});

it("leaves bales alone whose truck has been posted", () =>
  withFactoryWorld(async (w) => {
    const { orderId, bales } = await loadingWithBales(w, ["10.00"]);
    await postedTrip(w, orderId, [bales[0].reference]);
    const res = await w.agent
      .patch(`${order(orderId)}/bales/reprice-article`)
      .send({ articleCode: "ART-A", pricePerBale: 50 });
    expect(res.body).toMatchObject({ repriced: 0, skippedPosted: 1 });
    expect(await prices(w, orderId)).toEqual([10]);
  }));
