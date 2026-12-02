/**
 * A loading that ships by truck is closed through dispatch sign-off, not the
 * legacy Validate Loading: once it has any truck, Validate Loading refuses with
 * DISPATCH_CONSOLIDATION_REQUIRED before selling a bale or changing status.
 * After a truck has posted, the original order is locked against changes
 * except its scan-priority configuration, which may still be set and removed
 * (removing it never removes the loading). Over HTTP in rolled-back worlds.
 */
import { describe, expect, it } from "vitest";

import { createTrip, loadingWithBales, postedTrip } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

const orderUrl = (orderId: number) => `/api/factory/customer-orders/${orderId}`;

describe("orders shipped by truck", () => {
  it("refuses the legacy Validate Loading once the loading has a truck", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00", "12.00"]);
      await createTrip(w, orderId);
      const res = await w.agent.post(`${orderUrl(orderId)}/finalize-loading`).send({ txDate: "2026-06-05" });
      expect([res.status, res.body.code]).toEqual([409, "DISPATCH_CONSOLIDATION_REQUIRED"]);
      const [order] = await w.q(`SELECT status FROM customer_orders WHERE id = $1`, [orderId]);
      expect(order.status).toBe("LOADING");
      const statuses = await w.q(`SELECT DISTINCT status FROM factory_bales WHERE id = ANY($1::int[])`, [
        bales.map((b) => b.baleId),
      ]);
      expect(statuses).toEqual([{ status: "RESERVED_FOR_ORDER" }]);
    }));

  it("after a posted truck, allows only the scan-priority configuration to change", () =>
    withFactoryWorld(async (w) => {
      const { orderId, bales, customerId } = await loadingWithBales(w, ["10.00", "12.00"]);
      // Priority scanning works on a loading that follows a proforma.
      const proformaId = await w.one(
        `INSERT INTO customer_proformas (company_id, customer_id, name, is_active) VALUES ($1, $2, 'PF', true) RETURNING id`,
        [w.companyId, customerId]
      );
      await w.q(
        `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, quantity, price_per_bale)
         VALUES ($1, 'ART-A', 'Mixed Rags', 5, 10)`,
        [proformaId]
      );
      await w.q(`UPDATE customer_orders SET proforma_id_used = $1 WHERE id = $2`, [proformaId, orderId]);
      await postedTrip(w, orderId, [bales[0].reference]);

      const locked = await w.agent
        .post(`${orderUrl(orderId)}/bales/bulk-import`)
        .send({ locationId: w.locationId, refNumbers: [bales[1].reference] });
      expect([locked.status, locked.body.code]).toEqual([409, "POSTED_DISPATCH_LOCK"]);

      const priority = `${orderUrl(orderId)}/loading-list/priority-scan-config`;
      const set = await w.agent.put(priority).send({ color: "#B0E0E6", priority: 1, enabled: true });
      expect(set.status, set.text).toBe(200);
      const removed = await w.agent.delete(priority);
      expect(removed.status, removed.text).toBe(200);
      const [configs] = await w.q(
        `SELECT count(*)::int AS n FROM customer_order_priority_scan_configs WHERE order_id = $1`,
        [orderId]
      );
      expect(configs.n).toBe(0);
      const [order] = await w.q(`SELECT status, deleted_at FROM customer_orders WHERE id = $1`, [orderId]);
      expect(order).toEqual({ status: "LOADING", deleted_at: null });
    }));
});
