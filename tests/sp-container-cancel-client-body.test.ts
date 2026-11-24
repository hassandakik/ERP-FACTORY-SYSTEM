/**
 * The SP container cancel dialog (ContainerSpView) posts the body built by
 * buildSpContainerCancelBody. The SP access gate treats the cancel as a
 * sensitive action and demands the exact phrase "CANCEL SP CONTAINER", a
 * reason and an idempotency key; the client used to send only the reason, so
 * the button could never succeed. This posts the client's own body to the
 * real route.
 */
import { describe, expect, it } from "vitest";

import { buildSpContainerCancelBody } from "../client/src/pages/containers/spContainerCancelRequest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function openSpContainer(w: FactoryWorld) {
  await w.q(`UPDATE companies SET company_type = 'supplier_partner' WHERE id = $1`, [w.companyId]);
  return w.one(
    `INSERT INTO sp_containers (company_id, invoice_number, invoice_date, invoice_total_usd, supplier_name, status)
     VALUES ($1, $2, CURRENT_DATE, 0, 'Cancel Supplier', 'open') RETURNING id`,
    [w.companyId, `${w.tag}INV`]
  );
}

describe("POST /api/sp/containers/:id/cancel from the client dialog", () => {
  it("still refuses a body without the exact confirmation phrase", () =>
    withFactoryWorld(async (w) => {
      const container = await openSpContainer(w);
      const res = await w.agent
        .post(`/api/sp/containers/${container}/cancel`)
        .send({ reason: "Supplier withdrew the shipment" });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("SP_EXACT_CONFIRMATION_REQUIRED");
      const [row] = await w.q(`SELECT status FROM sp_containers WHERE id = $1`, [container]);
      expect(row.status).toBe("open");
    }));

  it("cancels the container with the body the client builds", () =>
    withFactoryWorld(async (w) => {
      const container = await openSpContainer(w);
      const body = buildSpContainerCancelBody("  Supplier withdrew the shipment ");
      expect(body.idempotencyKey).not.toBe(buildSpContainerCancelBody("x").idempotencyKey);
      const res = await w.agent.post(`/api/sp/containers/${container}/cancel`).send(body);
      expect(res.status).toBe(200);
      expect(res.body.container.status).toBe("cancelled");
      const [row] = await w.q(`SELECT status FROM sp_containers WHERE id = $1`, [container]);
      expect(row.status).toBe("cancelled");
    }));
});
