/** New records by a user who may only create, and the review of old Ignore Proforma requests. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";

const today = () => new Date().toISOString().slice(0, 10);
const refused = { code: "BUSINESS_ACTION_DENIED", message: "This business action is not permitted." };

async function customer(w: FactoryWorld, companyId = w.companyId) {
  return rowInserter(w.one)("customers", { company_id: companyId, code: `${w.tag}${companyId}`, legal_name: "Buyer" });
}

describe("a user who may only create", () => {
  it("creates a clean factory order and is refused every order that is not new", () =>
    withFactoryWorld(async (w) => {
      const agent = await w.agentFor("Create Only");
      const buyer = await customer(w);
      const other = await w.one(
        "INSERT INTO companies(code,name,company_type) VALUES($1,'Other','factory') RETURNING id",
        [`${w.tag}O`]
      );
      const foreignBuyer = await customer(w, other);
      const foreignPlace = await rowInserter(w.one)("locations", { company_id: other, code: `${w.tag}F`, name: "Far" });
      const order = (body: Record<string, unknown>) =>
        agent.post("/api/factory/customer-orders").send({ customerId: buyer, orderDate: today(), ...body });

      for (const body of [
        { orderDate: "2026-01-01" },
        { status: "LOADING" },
        { grandTotal: "5" },
        { customerId: foreignBuyer },
        { customerId: "x" },
        { locationId: foreignPlace },
      ]) {
        const res = await order(body);
        expect([res.status, res.body], JSON.stringify(body)).toEqual([403, refused]);
      }
      const made = await order({ locationId: w.locationId });
      expect(made.status).toBeLessThan(300);
      expect(await w.q("SELECT customer_id,status FROM customer_orders WHERE company_id=$1", [w.companyId])).toEqual([
        { customer_id: buyer, status: "DRAFT" },
      ]);

      const bales = (body: Record<string, unknown>) => agent.post("/api/factory/bales/create-batch").send(body);
      expect((await bales({ quantity: 201, weightPerBale: 45 })).body).toEqual(refused);
      expect((await bales({ quantity: 1, weightPerBale: 0 })).body).toEqual(refused);
    }));

  it("creates parties and items without opening amounts, and none once the page is switched off", () =>
    withFactoryWorld(
      async (w) => {
        const agent = await w.agentFor("Create Only");
        const party = { legalName: "New buyer", openingBalance: "0" };
        expect((await agent.post("/api/customers").send({ ...party, openingBalance: "10" })).body).toEqual(refused);
        expect((await agent.post("/api/suppliers").send({ legalName: "S", openingBalance: "10" })).body).toEqual(
          refused
        );
        expect((await agent.post("/api/stock-items").send({ name: "I", openingQty: "3" })).body).toEqual(refused);
        expect((await agent.post("/api/customers").send(party)).body).toMatchObject({ legalName: "New buyer" });
        expect(await w.q("SELECT legal_name FROM customers WHERE company_id=$1", [w.companyId])).toEqual([
          { legal_name: "New buyer" },
        ]);
        await rowInserter(w.one)("role_feature_permissions", {
          company_id: w.companyId,
          role: "Create Only",
          feature_key: "page_customers",
          enabled: false,
        });
        const off = await agent.post("/api/customers").send({ ...party, legalName: "Second" });
        expect([off.status, off.body]).toEqual([403, refused]);
      },
      { companyType: "erp" }
    ));

  it("creates rental units and contracts only as new, active ones", () =>
    withFactoryWorld(
      async (w) => {
        const agent = await w.agentFor("Create Only");
        const unit = { unitNumber: "S1", unitType: "SHOP", locationGroup: "Main" };
        const units = (body: Record<string, unknown>) => agent.post("/api/properties/rental/units").send(body);
        expect((await units({ ...unit, active: false })).body).toEqual(refused);
        const made = await units(unit);
        expect(made.status).toBeLessThan(300);
        const contract = { unitId: made.body.id, tenantName: "T", startDate: "2020-01-01", rentalAmount: "10" };
        const late = await agent.post("/api/properties/rental/contracts").send(contract);
        expect([late.status, late.body]).toEqual([403, refused]);
      },
      { companyType: "properties" }
    ));
});

describe("old requests to load without the proforma", () => {
  it("lets an Admin decide another user's request once, tells that user and keeps the record", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const order = await insert("customer_orders", {
        company_id: w.companyId,
        customer_id: await customer(w),
        order_date: "2026-03-01",
        container_number: "MSCU1234567",
      });
      await insert("role_feature_permissions", {
        company_id: w.companyId,
        role: "Normal User",
        feature_key: "mod_factory",
        enabled: true,
      });
      const worker = await w.agentFor("Normal User");
      const [{ id: workerId }] = await w.q<{ id: string }>(
        "SELECT user_id AS id FROM user_company_roles WHERE company_id=$1 AND user_id<>$2",
        [w.companyId, w.userId]
      );
      const ask = (user: string) =>
        insert("approval_requests", {
          company_id: w.companyId,
          action_type: "factory_ignore_proforma_v1",
          target_table: "customer_orders",
          target_record_id: order,
          requested_by_user_id: user,
          requested_by_username: "u",
        });
      const first = await ask(workerId);
      const second = await ask(workerId);
      const own = await ask(w.userId);
      const url = `/api/factory/customer-orders/${order}/ignore-proforma`;
      const decide = (agent: FactoryWorld["agent"], action: string, requestId?: number, at = url) =>
        agent.post(at).send({ action, ...(requestId ? { requestId } : {}) });

      expect((await decide(worker, "approve", first)).status).toBe(403);
      expect((await decide(w.agent, "approve", own)).status).toBe(409);
      const none = await decide(w.agent, "approve", first, "/api/factory/customer-orders/999999999/ignore-proforma");
      expect([none.status, none.body]).toEqual([404, { message: "Loading not available" }]);
      expect((await decide(w.agent, "approve", first)).body).toEqual({ status: "approved" });
      const again = await decide(w.agent, "reject", first);
      expect([again.status, again.body]).toEqual([409, { message: "This request is no longer pending" }]);
      expect((await decide(w.agent, "reject", second)).body).toEqual({ status: "rejected" });
      expect((await decide(worker, "request")).body).toEqual({ status: "approved" });

      expect(
        await w.q(
          "SELECT id,status,reviewed_by_username AS by FROM approval_requests WHERE company_id=$1 ORDER BY id",
          [w.companyId]
        )
      ).toEqual([
        { id: first, status: "approved", by: w.username },
        { id: second, status: "rejected", by: w.username },
        { id: own, status: "pending", by: null },
      ]);
      const told = await w.q<{ title: string; message: string }>(
        "SELECT title,message FROM notifications WHERE recipient_user_id=$1 AND entity_id=$2 ORDER BY id",
        [workerId, order]
      );
      expect(told.map((row) => row.title)).toEqual(["Ignore Proforma approved", "Ignore Proforma rejected"]);
      expect(told[0].message).toBe(
        `${w.username} approved your Ignore Proforma request for MSCU1234567 (loading #${order}).`
      );
      expect(
        await w.q(
          "SELECT record_id::int AS id FROM audit_log WHERE table_name='approval_requests' AND company_id=$1 ORDER BY id",
          [w.companyId]
        )
      ).toEqual([{ id: first }, { id: second }]);

      await w.q("UPDATE customer_orders SET deleted_at=now() WHERE id=$1", [order]);
      expect((await decide(w.agent, "approve", own)).status).toBe(404);
      expect((await w.agent.get(url)).status).toBe(404);
    }));
});
