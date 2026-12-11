/**
 * POST /api/factory/customer-orders/:id/cancel takes no supervisor step-up:
 * the V5 allocation and pending-loadings cancel dialogs are plain
 * confirmations and never collect credentials. A body that carries supervisor
 * credentials is refused (400) instead of being silently ignored, so nobody
 * can believe a password was checked when it was not; the body the client
 * sends ({}) cancels the order.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function draftOrder(w: FactoryWorld) {
  const customer = await w.one(
    `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Buyer') RETURNING id`,
    [w.companyId, `${w.tag}C`]
  );
  return w.one(
    `INSERT INTO customer_orders (company_id, customer_id, order_date, status)
     VALUES ($1, $2, CURRENT_DATE, 'DRAFT') RETURNING id`,
    [w.companyId, customer]
  );
}

describe("POST /api/factory/customer-orders/:id/cancel", () => {
  it("refuses supervisor credentials it would not verify and leaves the order open", () =>
    withFactoryWorld(async (w) => {
      const order = await draftOrder(w);
      const res = await w.agent
        .post(`/api/factory/customer-orders/${order}/cancel`)
        .send({ supervisorUsername: "boss", supervisorPassword: "wrong-password" });
      expect(res.status).toBe(400);
      const [row] = await w.q(`SELECT status FROM customer_orders WHERE id = $1`, [order]);
      expect(row.status).toBe("DRAFT");
    }));

  it("cancels the order with the body the client sends", () =>
    withFactoryWorld(async (w) => {
      const order = await draftOrder(w);
      const res = await w.agent.post(`/api/factory/customer-orders/${order}/cancel`).send({});
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("CANCELLED");
      const [row] = await w.q(`SELECT status FROM customer_orders WHERE id = $1`, [order]);
      expect(row.status).toBe("CANCELLED");
    }));
});
