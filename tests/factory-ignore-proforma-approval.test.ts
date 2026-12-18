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

describe("Factory Ignore Proforma without approval", () => {
  it("allows existing loading users to bypass directly on each loading and creates no approval requests", async () => {
    await withFactoryWorld(async w => {
      const { orderId } = await loadingWithBales(w, ["10"]);
      const sibling = await loadingWithBales(w, ["10"]);
      const loader = await w.agentFor("Manager");
      const other = await w.agentFor("Manager");
      const owner = await w.agentFor("Owner");
      const reference = `${w.tag}-DIRECT`;
      const bulkRef = `${w.tag}-BULK`;
      await makeBale(w, reference);
      await makeBale(w, bulkRef);

      expect((await w.agent.get(path(orderId))).body.allowed).toBe(true);
      expect((await owner.get(path(orderId))).body.allowed).toBe(true);
      expect((await loader.get(path(orderId))).body).toMatchObject({ allowed: true, canReview: false, pending: [] });
      expect((await other.get(path(orderId))).body.allowed).toBe(true);
      expect((await loader.get(path(sibling.orderId))).body.allowed).toBe(true);
      expect((await loader.post(`/api/factory/customer-orders/${orderId}/bales`).send({
        scanCode: reference, locationId: w.locationId, allowBypassProforma: true,
      })).status).toBe(200);
      const bulk = await other.post(`/api/factory/customer-orders/${sibling.orderId}/bales/bulk-import`).send({
        locationId: w.locationId, refNumbers: [bulkRef], allowBypassProforma: true,
      });
      expect(bulk.status).toBe(200);
      expect(bulk.body.added).toBe(1);
      expect((await loader.post(path(orderId)).send({ action: "request" })).body.status).toBe("approved");
      expect(await w.q(
        "SELECT id FROM approval_requests WHERE company_id = $1 AND action_type = 'factory_ignore_proforma_v1'",
        [w.companyId]
      )).toHaveLength(0);
      expect(await w.q(
        "SELECT id FROM notifications WHERE company_id = $1 AND event_type = 'FACTORY_IGNORE_PROFORMA_APPROVAL'",
        [w.companyId]
      )).toHaveLength(0);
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
