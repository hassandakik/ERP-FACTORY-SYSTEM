import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { loadingWithBales } from "./helpers/dispatchFlowFixture";

const path = (orderId: number) => `/api/factory/customer-orders/${orderId}/ignore-proforma`;

async function makeBale(w: FactoryWorld, reference: string) {
  await w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, article_code, weight_kg, cost_per_kg, total_cost, status, erp_location_id)
     VALUES ($1, $2, $2, 'NOT-LISTED', 20, 1, 20, 'IN_STOCK', $3) RETURNING id`,
    [w.companyId, reference, w.locationId]
  );
}

describe("Factory per-loading Ignore Proforma approval", () => {
  it("requires a separate approval for each user and loading, notifies reviewers, and blocks direct bypass", async () => {
    await withFactoryWorld(async w => {
      const { orderId } = await loadingWithBales(w, ["10"]);
      const sibling = await loadingWithBales(w, ["10"]);
      const loader = await w.agentFor("Manager");
      const owner = await w.agentFor("Owner");
      const other = await w.agentFor("Manager");
      const reference = `${w.tag}-APPROVAL`;
      await makeBale(w, reference);
      const scan = (id: number) => loader.post(`/api/factory/customer-orders/${id}/bales`).send({
        scanCode: reference, locationId: w.locationId, allowBypassProforma: true,
      });
      expect((await w.agent.get(path(orderId))).body.allowed).toBe(true);
      expect((await owner.get(path(orderId))).body.allowed).toBe(true);
      expect((await loader.get(path(orderId))).body.allowed).toBe(false);
      expect((await scan(orderId)).status).toBe(403);
      expect((await loader.post(`/api/factory/customer-orders/${orderId}/bales/bulk-import`).send({
        locationId: w.locationId, refNumbers: [reference], allowBypassProforma: true,
      })).status).toBe(403);
      expect((await loader.post(path(orderId)).send({ action: "request" })).body.status).toBe("pending");
      expect((await loader.post(path(orderId)).send({ action: "request" })).body.status).toBe("pending");
      const pending = (await w.agent.get(path(orderId))).body.pending;
      expect(pending).toHaveLength(1);
      const requestId = pending[0].id;
      const notes = await w.q(
        `SELECT n.id, ucr.role FROM notifications n JOIN user_company_roles ucr
         ON ucr.company_id = n.company_id AND ucr.user_id = n.recipient_user_id
         WHERE n.company_id = $1 AND n.entity_id = $2 AND n.event_type = 'FACTORY_IGNORE_PROFORMA_APPROVAL'`,
        [w.companyId, orderId]
      );
      expect(notes.map(n => n.role).sort()).toEqual(["Admin", "Owner"]);
      expect((await loader.post(path(orderId)).send({ action: "approve", requestId })).status).toBe(403);
      expect((await w.agent.post(`/api/approvals/${requestId}/approve`).send({})).status).toBe(403);
      expect((await owner.post(path(sibling.orderId)).send({ action: "approve", requestId })).status).toBe(409);
      expect((await owner.post(path(orderId)).send({ action: "approve", requestId })).body.status).toBe("approved");
      expect((await loader.get(path(orderId))).body.allowed).toBe(true);
      expect((await other.get(path(orderId))).body.allowed).toBe(false);
      expect((await loader.get(path(sibling.orderId))).body.allowed).toBe(false);
      expect((await scan(sibling.orderId)).status).toBe(403);
      expect((await scan(orderId)).status).toBe(200);
      expect((await owner.post(path(orderId)).send({ action: "reject", requestId })).status).toBe(409);
    });
  });

  it("rejects a generic approval forged with the reserved action type", async () => {
    await withFactoryWorld(async w => {
      const response = await w.agent.post("/api/approvals").send({
        actionType: "factory_ignore_proforma_v1", targetTable: "customer_orders", targetRecordId: 1,
      });
      expect(response.status).toBe(403);
    });
  });
});
