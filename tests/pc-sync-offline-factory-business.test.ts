/**
 * Full offline mode (Phase E4 to E8): the factory's business screens on a PC
 * offline, replayed in the cloud through the live routes (`factory.request.v1`).
 *
 * Proves, one flow per area: a customer and an order for it made on the PC
 * reach the cloud with the order naming the cloud's customer (E4); a dispatch
 * batch made on the PC reaches the cloud (E5); a worker advance and the payroll
 * that deducts it, both made on the PC, replay in order with the same figures
 * (E6, E7); a supplier and a transporter made on the PC reach the cloud (E8).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { createPcFactoryHarness, type PcFactoryHarness } from "./helpers/pcFactoryHarness";

const PREFIX = "pcfacte4";
const PERIOD_START = "2026-08-01";
const PERIOD_END = "2026-08-31";
let h: PcFactoryHarness;
let workerId: number;
let customerId: number;
let proformaId: number;

beforeAll(async () => {
  h = await createPcFactoryHarness(PREFIX, "pcsync_local_factory_business_test", async (ctx) => {
    await pool.query("UPDATE companies SET company_type = 'factory' WHERE id = $1", [ctx.companyId]);
    workerId = Number(
      (
        await pool.query(
          `INSERT INTO factory_workers (company_id, full_name, salary_type, base_salary, active)
           VALUES ($1, $2, 'Monthly', '1000.00', true) RETURNING id`,
          [ctx.companyId, `${PREFIX} Worker`]
        )
      ).rows[0].id
    );
    customerId = Number(
      (
        await pool.query(
          `INSERT INTO customers (company_id, code, legal_name, active)
           VALUES ($1, $2, $3, true) RETURNING id`,
          [ctx.companyId, `${PREFIX}-C1`, `${PREFIX} Seeded Customer`]
        )
      ).rows[0].id
    );
    proformaId = Number(
      (
        await pool.query(
          `INSERT INTO customer_proformas (company_id, customer_id, name, status)
           VALUES ($1, $2, $3, 'ACTIVE') RETURNING id`,
          [ctx.companyId, customerId, `${PREFIX} proforma`]
        )
      ).rows[0].id
    );
  });
}, 300_000);

afterAll(async () => {
  const companyId = h?.ctx.companyId;
  if (companyId) {
    for (const table of [
      "accounting_posting_requests",
      "factory_advance_repayments",
      "factory_worker_advances",
      "factory_daybook_entries",
      "factory_payrolls",
      "factory_workers",
    ]) {
      await pool.query(`DELETE FROM ${table} WHERE company_id = $1`, [companyId]).catch(() => undefined);
    }
  }
  await h?.close();
}, 120_000);

describe("PC offline factory business screens", () => {
  it("E4: a customer and an order for it made on the PC reach the cloud", async () => {
    const customer = await h.pc
      .post("/api/factory/customers")
      .send({ legalName: `${PREFIX} PC Customer`, active: true });
    expect(customer.status, JSON.stringify(customer.body)).toBeLessThan(300);
    const localCustomerId = Number(customer.body.id);
    expect(localCustomerId).toBeGreaterThanOrEqual(1_000_000_000);
    const order = await h.pc
      .post("/api/factory/customer-orders")
      .send({ customerId: localCustomerId, orderDate: PERIOD_START });
    expect(order.status, JSON.stringify(order.body)).toBe(200);
    const localOrderId = Number(order.body.id);
    await h.deliverAll();
    const cloudCustomerId = await h.cloudIdOf(localCustomerId);
    const cloudOrderId = await h.cloudIdOf(localOrderId);
    expect(cloudCustomerId).not.toBeNull();
    const cloud = await pool.query("SELECT customer_id FROM customer_orders WHERE id = $1", [cloudOrderId]);
    expect(Number(cloud.rows[0].customer_id)).toBe(cloudCustomerId);
  });

  it("E5: a dispatch batch made on the PC reaches the cloud", async () => {
    const batch = await h.pc
      .post("/api/factory/dispatch-batches")
      .send({ customerId, proformaId, batchDate: PERIOD_START, destination: `${PREFIX} port` });
    expect(batch.status, JSON.stringify(batch.body)).toBe(201);
    const localBatchId = Number(batch.body.batch.id);
    await h.deliverAll();
    const cloudBatchId = await h.cloudIdOf(localBatchId);
    expect(cloudBatchId).not.toBeNull();
    const cloud = await pool.query("SELECT destination FROM customer_dispatch_batches WHERE id = $1", [cloudBatchId]);
    expect(cloud.rows[0].destination).toBe(`${PREFIX} port`);
  });

  it("E6 and E7: an advance and the payroll that deducts it replay in order with the same figures", async () => {
    const advance = await h.pc.post(`/api/factory/workers/${workerId}/advances`).send({
      companyId: h.ctx.companyId,
      amount: "200.00",
      advanceDate: "2026-07-20",
      cashAccountId: h.ctx.cashAccountId,
      repaymentType: "salary_deduction",
    });
    expect(advance.status, JSON.stringify(advance.body)).toBe(200);
    const payroll = await h.pc
      .post("/api/factory/payroll/generate")
      .send({ companyId: h.ctx.companyId, startDate: PERIOD_START, endDate: PERIOD_END });
    expect(payroll.status, JSON.stringify(payroll.body)).toBe(200);
    const localPayrollId = Number(payroll.body[0].id);
    const entries = await h.outbox();
    expect(entries.map((e) => e.route)).toEqual(["/api/factory/workers/:id/advances", "/api/factory/payroll/generate"]);
    await h.deliverAll();
    const cloudPayrollId = await h.cloudIdOf(localPayrollId);
    const cloud = await pool.query("SELECT advances, net_salary FROM factory_payrolls WHERE id = $1", [cloudPayrollId]);
    expect(Number(cloud.rows[0].advances)).toBeCloseTo(200, 2);
    expect(Number(cloud.rows[0].net_salary)).toBeCloseTo(800, 2);
  });

  it("E8: a supplier and a transporter made on the PC reach the cloud", async () => {
    const supplier = await h.pc.post("/api/factory/suppliers").send({ name: `${PREFIX} PC Supplier` });
    expect(supplier.status, JSON.stringify(supplier.body)).toBe(200);
    const transporter = await h.pc.post("/api/factory/transporters").send({ name: `${PREFIX} PC Transporter` });
    expect(transporter.status, JSON.stringify(transporter.body)).toBe(200);
    await h.deliverAll();
    expect(await h.cloudIdOf(Number(supplier.body.id))).not.toBeNull();
    expect(await h.cloudIdOf(Number(transporter.body.id))).not.toBeNull();
  });
});
