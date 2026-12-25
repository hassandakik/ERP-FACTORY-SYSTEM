/** Container plans over the factory's bales: what each step refuses, and that a refusal leaves the plan as it was. */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const PLANS = "/api/factory/v5/container-plans";
const MISSING = 2_147_483_000;
const NO_PLAN = [404, "Container plan not found"];

async function bales(w: FactoryWorld, count: number, article = `${w.tag}A`) {
  for (let i = 0; i < count; i += 1) {
    await rowInserter(w.one)("factory_bales", {
      company_id: w.companyId,
      bale_code: `${article}-${i}`,
      reference_number: `${article}-${i}`,
      article_code: article,
      product_name: `${article} bale`,
      erp_location_id: w.locationId,
      weight_kg: "25.000",
      cost_per_kg: "1.0000000",
      total_cost: "25.0000000",
      status: "IN_STOCK",
    });
  }
}

async function planOf(w: FactoryWorld, over: object = {}) {
  const res = await w.agent.post(PLANS).send({ name: "Plan", capacityBales: 2, includeGarbageWipers: false, ...over });
  expect(res.status).toBe(201);
  const id = Number(res.body.plan.id);
  const [first] = await containersOf(w, id);
  return { id, container: Number(first.id) };
}
const containersOf = (w: FactoryWorld, plan: number) =>
  w.q<{ id: number; is_locked: boolean; status: string }>(
    `SELECT c.id, c.is_locked, p.status FROM factory_container_plan_containers c
       JOIN factory_container_plans p ON p.id = c.plan_id WHERE c.plan_id = $1 ORDER BY c.position`,
    [plan]
  );
const answer = (res: { status: number; body: { message?: string } }) => [res.status, res.body.message];

describe("container plans", () => {
  it("every change to a plan the company does not have answers 404", async () => {
    await withFactoryWorld(async (w) => {
      const at = `${PLANS}/${MISSING}`;
      const box = `${at}/containers/1`;
      const lines = [{ articleCode: "A", qty: 1 }];
      const answers = [
        await w.agent.post(`${at}/optimize/apply`).send({}),
        await w.agent.patch(`${box}/lock`).send({ isLocked: true }),
        await w.agent.post(`${at}/rebalance`).send({}),
        await w.agent.delete(at).send({}),
        await w.agent.put(`${box}/allocations`).send({ customerId: 1, lines }),
        await w.agent.patch(`${box}/shipment`).send({ carrier: "Line" }),
        await w.agent.post(`${box}/shipment/status`).send({ toStatus: "LOADING" }),
        await w.agent.post(`${at}/reconcile`).send({}),
        await w.agent.post(`${box}/bales`).send({ auto: true }),
      ];
      expect(answers.map(answer)).toEqual(answers.map(() => NO_PLAN));
    });
  });

  it("a container or customer that is not of the plan changes nothing", async () => {
    await withFactoryWorld(async (w) => {
      await bales(w, 4);
      const plan = await planOf(w);
      const at = `${PLANS}/${plan.id}`;
      const box = `${at}/containers/${MISSING}`;
      const customer = await rowInserter(w.one)("customers", {
        company_id: w.companyId,
        code: `${w.tag}C`,
        legal_name: "Buyer",
      });
      const lines = [{ articleCode: `${w.tag}A`, qty: 1 }];
      const before = await containersOf(w, plan.id);
      expect(answer(await w.agent.patch(`${box}/lock`).send({ isLocked: true }))).toEqual([404, "Container not found"]);
      const notInPlan = [
        await w.agent.put(`${box}/allocations`).send({ customerId: customer, lines }),
        await w.agent.patch(`${box}/shipment`).send({ carrier: "Line" }),
        await w.agent.post(`${box}/shipment/status`).send({ toStatus: "LOADING" }),
        await w.agent.post(`${box}/bales`).send({ auto: true }),
      ];
      expect(notInPlan.map(answer)).toEqual(notInPlan.map(() => [404, "Container not found in this plan"]));
      const real = `${at}/containers/${plan.container}`;
      expect(answer(await w.agent.put(`${real}/allocations`).send({ customerId: MISSING, lines }))).toEqual([
        404,
        "Customer not found",
      ]);
      expect(
        answer(await w.agent.put(`${real}/allocations`).send({ customerId: customer, orderId: MISSING, lines }))
      ).toEqual([404, "No outstanding order demand found for this customer"]);
      expect(await containersOf(w, plan.id)).toEqual(before);
      expect(await w.q("SELECT id FROM factory_container_plan_allocations WHERE plan_id = $1", [plan.id])).toEqual([]);
    });
  });

  it("one request assigns at most the batch limit of bales", async () => {
    await withFactoryWorld(async (w) => {
      await bales(w, 2);
      const plan = await planOf(w);
      const res = await w.agent
        .post(`${PLANS}/${plan.id}/containers/${plan.container}/bales`)
        .send({ baleCodes: Array.from({ length: 5001 }, (_, i) => `CODE-${i}`) });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/^Assign at most \d+ bales in one request$/);
    });
  });

  it("only a draft plan is optimized or reconciled, and only when there is stock to lay out", async () => {
    await withFactoryWorld(async (w) => {
      const empty = await w.agent.post(PLANS).send({ name: "Empty", capacityBales: 2 });
      expect(answer(empty)).toEqual([409, "There is no positive uncommitted stock available to save."]);
      await bales(w, 4);
      const plan = await planOf(w);
      const at = `${PLANS}/${plan.id}`;
      await w.q("UPDATE factory_container_plans SET status = 'READY' WHERE id = $1", [plan.id]);
      const before = await containersOf(w, plan.id);
      expect(answer(await w.agent.post(`${at}/optimize/apply`).send({}))).toEqual([
        409,
        "Only draft container plans can be optimized.",
      ]);
      expect(answer(await w.agent.post(`${at}/reconcile`).send({}))).toEqual([
        409,
        "Only draft container plans can be reconciled.",
      ]);
      expect(await containersOf(w, plan.id)).toEqual(before);
      await w.q("UPDATE factory_container_plans SET status = 'DRAFT' WHERE id = $1", [plan.id]);
      await w.q("DELETE FROM factory_bales WHERE company_id = $1", [w.companyId]);
      expect(answer(await w.agent.post(`${at}/optimize/apply`).send({}))).toEqual([
        409,
        "There is no stock to lay out right now.",
      ]);
      expect((await containersOf(w, plan.id)).length).toBe(before.length);
    });
  });

  it("containers fuller than the plan's capacity are not rebalanced", async () => {
    await withFactoryWorld(async (w) => {
      await bales(w, 4);
      const plan = await planOf(w);
      await w.q("UPDATE factory_container_plans SET capacity_bales = 1 WHERE id = $1", [plan.id]);
      const lines = () =>
        w.q("SELECT plan_container_id, planned_qty FROM factory_container_plan_lines WHERE plan_id = $1 ORDER BY id", [
          plan.id,
        ]);
      const before = await lines();
      const res = await w.agent.post(`${PLANS}/${plan.id}/rebalance`).send({});
      expect(answer(res)).toEqual([409, "Container 1 exceeds the 1-bale capacity."]);
      expect(await lines()).toEqual(before);
    });
  });

  it("an optimizer preview honours the customer priorities that are valid", async () => {
    await withFactoryWorld(async (w) => {
      await bales(w, 4);
      const res = await w.agent.post(`${PLANS}/optimize`).send({
        capacityBales: 2,
        customerPriorities: [
          { customerId: MISSING, priority: 2.9 },
          { customerId: 0, priority: 1 },
        ],
      });
      expect(res.status).toBe(200);
      expect(res.body.suggestion).toMatchObject({ containerCount: 2 });
    });
  });
});

describe("the stock allocation table", () => {
  it("filters by product, customer, proforma, container and status", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      await bales(w, 3);
      await bales(w, 1, `${w.tag}B`);
      const customer = await insert("customers", {
        company_id: w.companyId,
        code: `${w.tag}C`,
        legal_name: "Acme Trading",
      });
      const proforma = await insert("customer_proformas", {
        company_id: w.companyId,
        customer_id: customer,
        name: "Spring order",
        status: "APPROVED",
        is_active: true,
      });
      await insert("customer_proforma_lines", {
        proforma_id: proforma,
        article_code: `${w.tag}A`,
        product_name: "Bale A",
        price_per_bale: "10",
        quantity: "2",
      });
      const order = await insert("customer_orders", {
        company_id: w.companyId,
        customer_id: customer,
        order_date: "2026-06-15",
        status: "LOADING",
        location_id: w.locationId,
        proforma_id_used: proforma,
        container_number: "MSCU1234567",
      });
      await insert("customer_order_expected_lines", {
        company_id: w.companyId,
        proforma_id: proforma,
        order_id: order,
        article_code: `${w.tag}A`,
        expected_qty: 2,
        product_name: "Bale A",
      });
      const codes = async (filters: Record<string, string>) => {
        const res = await w.agent.get(`/api/factory/v5/stock-allocation?${new URLSearchParams(filters)}`);
        expect(res.status).toBe(200);
        return res.body.rows.map((row: { articleCode: string }) => row.articleCode).sort();
      };
      const [A, B] = [`${w.tag}A`, `${w.tag}B`];
      expect(await codes({ hideZero: "true" })).toEqual([A, B]);
      expect(await codes({ productFilter: B })).toEqual([B]);
      expect(await codes({ customerFilter: "acme" })).toEqual([A]);
      expect(await codes({ proformaFilter: "spring" })).toEqual([A]);
      expect(await codes({ proformaFilter: "autumn" })).toEqual([]);
      expect(await codes({ statusFilter: "loading" })).toEqual([A]);
      expect(await codes({ statusFilter: "FINALIZED" })).toEqual([]);
      expect(await codes({ containerFilter: "no such container" })).toEqual([]);
      const compact = await w.agent.get("/api/factory/v5/stock-allocation").query({ view: "availability" });
      expect(compact.body.rows).toContainEqual({ articleCode: A, freeToPromise: 1 });
      for (const reserved of [true, false]) {
        const toggled = await w.agent
          .post("/api/factory/stock-allocation/reservations/toggle")
          .send({ proformaId: proforma, articleCode: A });
        expect(toggled.body).toEqual({ reserved });
        const rows = await w.q("SELECT id FROM proforma_stock_reservations WHERE proforma_id = $1", [proforma]);
        expect(rows.length).toBe(reserved ? 1 : 0);
      }
      for (const path of [
        "/api/factory/stock-allocation/loading-mode",
        "/api/factory/v2/stock-allocation/loading-mode",
      ]) {
        const res = await w.agent.get(path);
        expect(res.status).toBe(200);
        expect(res.body.loadings).toMatchObject([
          { containerNumber: "MSCU1234567", proformaTargets: [{ articleCode: A }] },
        ]);
      }
    });
  });
});
