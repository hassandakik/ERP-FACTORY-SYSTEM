/** Factory charges, settlements and transfers: a request that cannot be booked is refused whole, and rounding never loses an amount. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { pruneOverAllocatedPlanAllocations } from "../server/routes/factory/stock-allocation-v5/container-plan-bale-prune";
import { syncProformaReservations } from "../server/services/factory/stock-allocation-v2/_stockReservationHelper";
import { rowInserter } from "./helpers/insertRow";
import { whileFailing } from "./helpers/money99aRoute";
import { ledgerOf } from "./helpers/money99aVoucher";
import { strangerCompany } from "./helpers/money99dAlone";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID } from "./helpers/routeReplies";

/** An offloaded container of 100 kg at 2.00, half of it used by an open mix batch. */
async function received(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const supplier = await insert("factory_suppliers", { company_id, name: "Mill" });
  const container = await insert("factory_containers", {
    company_id,
    container_number: `${w.tag}C`,
    supplier_id: supplier,
    currency_code: "USD",
    fx_rate_to_usd: "1",
    fx_rate_confirmed: true,
    fx_rate_source: "manual",
    rate_per_kg: "2",
    rate_per_kg_usd: "2",
    total_kg: "100",
    actual_received_kg: "100",
    status: "OFFLOADED",
    arrival_date: "2026-06-08",
    duty_status: "NONE",
    freight: "0",
    other_charges: "0",
    commission_amount: "0",
    final_payable_amount: "200",
    final_payable_amount_usd: "200",
  });
  await insert("factory_raw_stock", {
    company_id,
    container_id: container,
    received_kg: "100",
    used_kg: "50",
    cost_per_kg: "2",
    cost_per_kg_usd: "2",
  });
  const batch = await insert("factory_mix_batches", {
    company_id,
    batch_code: `${w.tag}B`,
    status: "OPEN",
    total_weight_kg: "50",
    cost_per_kg: "2",
    total_cost: "100",
  });
  await insert("factory_mix_batch_sources", {
    mix_batch_id: batch,
    container_id: container,
    weight_kg: "50",
    cost_per_kg: "2",
    total_cost: "100",
  });
  const cost = async () =>
    (await w.q("SELECT cost_per_kg::float8 AS cost FROM factory_mix_batches WHERE id = $1", [batch]))[0].cost;
  return { insert, supplier, container, batch, cost, url: `/api/factory/containers/${container}/post-offload-charges` };
}

describe("a charge after the offload", () => {
  it("needs one ledger account or one supplier of this company", () =>
    withFactoryWorld(async (w) => {
      const { insert, supplier, url } = await received(w);
      const ledger = await ledgerOf(w, "FORK", "Expense");
      const foreign = await insert("ledger_accounts", {
        company_id: await strangerCompany(w),
        code: "F",
        name: "Foreign",
        account_type: "Expense",
      });
      const charge = (owner: object) => ({ charges: [{ description: "Forklift", amount: "20", ...owner }] });
      const one = "Each post-offload charge needs exactly one ledger account or supplier before it can be saved.";
      const own = "Post-offload ledger account must belong to the selected factory company";
      await expectReplies(w, [
        ["post", url, charge({}), 400, one],
        ["post", url, charge({ ledgerAccountId: String(ledger), supplierId: String(supplier) }), 400, one],
        ["post", url, charge({ ledgerAccountId: String(foreign) }), 400, own],
      ]);
      expect(
        await w.q("SELECT id FROM factory_offload_additional_charges WHERE company_id = $1", [w.companyId])
      ).toEqual([]);
    }));

  it("reprices the open batch of that container when it is added, edited and undone", () =>
    withFactoryWorld(async (w) => {
      const { container, batch, cost, url } = await received(w);
      const ledger = await ledgerOf(w, "FORK", "Expense");
      const add = await w.agent
        .post(url)
        .send({ txDate: "2026-06-10", charges: [{ description: "Forklift", amount: "20", ledgerAccountId: ledger }] });
      expect(add.status, add.text).toBeLessThan(300);
      const [charge] = await w.q<{ id: number }>(
        "SELECT id FROM factory_offload_additional_charges WHERE container_id = $1",
        [container]
      );
      expect(await cost()).toBeCloseTo(2.2, 6);
      const at = `${url}/${charge.id}`;
      const edited = await w.agent
        .patch(at)
        .send({ txDate: "2026-06-11", description: "Forklift", amount: "40", ledgerAccountId: ledger });
      expect(edited.body.affectedBatches).toMatchObject([{ batchId: batch }]);
      expect(await cost()).toBeCloseTo(2.4, 6);
      const lost = await whileFailing(w, /factory_mix_batch/, () =>
        w.agent.delete(at).send({ undoDate: "2026-06-12" })
      );
      expect(lost.status).toBe(500);
      expect(await cost()).toBeCloseTo(2.4, 6);
      const undone = await w.agent.delete(at).send({ undoDate: "2026-06-12" });
      expect(undone.body.affectedBatches, undone.text).toMatchObject([{ batchId: batch }]);
      expect(await cost()).toBeCloseTo(2, 6);
    }));
});

describe("a partly received container", () => {
  it("is offered for more receipts with the cost of what was received", () =>
    withFactoryWorld(async (w) => {
      const { container } = await received(w);
      await w.q("UPDATE factory_containers SET status = 'PARTIALLY_RECEIVED', actual_received_kg = 40 WHERE id = $1", [
        container,
      ]);
      const res = await w.agent.get("/api/factory/raw-stock/available-containers");
      expect(res.status, res.text).toBe(200);
      const row = res.body.find((one: { id: number }) => one.id === container);
      expect(Number(row.fixedCostPerKg)).toBe(2);
    }));
});

describe("a broker settlement", () => {
  it("too small to reach any supplier is refused, and a commission never moves more than was booked", () =>
    withFactoryWorld(async (w) => {
      const { insert, supplier } = await received(w);
      const broker = await insert("factory_suppliers", { company_id: w.companyId, name: "Broker" });
      await w.q("UPDATE factory_suppliers SET parent_id = $1 WHERE id = $2", [broker, supplier]);
      const settle = await w.agent
        .post(`/api/factory/suppliers/${broker}/bulk-fx-settlement`)
        .send({ fromCurrencyCode: "USD", totalAmount: "0.0005", fxRateToUsd: "1", date: "2026-06-10" });
      expect(settle.status, settle.text).toBe(400);
      const commission = await w.agent.post("/api/factory/supplier-fx-transfers").send({
        fromSupplierId: supplier,
        toSupplierId: broker,
        fromCurrencyCode: "USD",
        fromAmount: "5",
        fxRateToUsd: "1",
        toAmountUsd: "5",
        date: "2026-06-10",
        sourceType: "commission",
      });
      expect(commission.status).toBeGreaterThanOrEqual(400);
      expect(await w.q("SELECT id FROM factory_supplier_fx_transfers WHERE company_id = $1", [w.companyId])).toEqual(
        []
      );
    }));
});

describe("a container plan", () => {
  it("gives back the bales above the planned quantity and keeps the rest", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company_id = w.companyId;
      const customer = await insert("customers", { company_id, code: `${w.tag}C`, legal_name: "Buyer" });
      const plan = await insert("factory_container_plans", { company_id, name: "Plan", capacity_bales: 100 });
      const container = await insert("factory_container_plan_containers", {
        company_id,
        plan_id: plan,
        position: 1,
        name: "One",
        capacity_bales: 100,
      });
      const second = await insert("customers", { company_id, code: `${w.tag}D`, legal_name: "Second" });
      const row = { company_id, plan_id: plan, plan_container_id: container, article_code: "A", product_name: "Rags" };
      await insert("factory_container_plan_lines", { ...row, planned_qty: 5 });
      await insert("factory_container_plan_allocations", { ...row, customer_id: customer, allocated_qty: 5 });
      await insert("factory_container_plan_allocations", { ...row, customer_id: second, allocated_qty: 4 });
      const kept = async () =>
        (
          await w.q(
            "SELECT COALESCE(SUM(allocated_qty), 0)::int AS n FROM factory_container_plan_allocations WHERE plan_id = $1",
            [plan]
          )
        )[0].n;
      expect(await pruneOverAllocatedPlanAllocations(w.client, company_id, plan)).toBeGreaterThan(0);
      expect(await kept()).toBe(5);
      expect(await pruneOverAllocatedPlanAllocations(w.client, company_id, plan)).toBe(0);
    }));

  it("reserves nothing for a proforma that does not exist or has no lines", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const customer = await insert("customers", { company_id: w.companyId, code: `${w.tag}C`, legal_name: "Buyer" });
      const empty = await insert("customer_proformas", {
        company_id: w.companyId,
        customer_id: customer,
        name: "Empty",
      });
      await syncProformaReservations(db, w.companyId, MISSING_ID);
      await syncProformaReservations(db, w.companyId, empty);
      const rows = await w.q("SELECT id FROM proforma_stock_reservations WHERE company_id = $1", [w.companyId]);
      expect(rows).toEqual([]);
    }));
});
