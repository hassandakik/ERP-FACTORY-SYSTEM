/**
 * Full offline mode (Phase E2): the factory floor's daily work on a PC offline,
 * replayed in the cloud through the live routes (`factory.request.v1`).
 *
 * Proves: a stock entry (bales finalized onto a location) made on the PC is
 * replayed once and its bales filed against the PC's; a supplier-less raw stock
 * adjustment made on the PC reaches the cloud, and removing it on the PC by its
 * local id removes the cloud's.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { createPcFactoryHarness, type PcFactoryHarness } from "./helpers/pcFactoryHarness";
import { defined } from "@shared/defined";

const PREFIX = "pcfacte2";
const DATE = new Date().toISOString().slice(0, 10);
let h: PcFactoryHarness;
let productId: number;
let workerId: number;
let mixBatchId: number;

beforeAll(async () => {
  h = await createPcFactoryHarness(PREFIX, "pcsync_local_factory_floor_test", async (ctx) => {
    await pool.query("UPDATE companies SET company_type = 'factory' WHERE id = $1", [ctx.companyId]);
    const category = await pool.query(
      `INSERT INTO factory_categories (company_id, name, is_active) VALUES ($1, 'E2 Production', true) RETURNING id`,
      [ctx.companyId]
    );
    productId = Number(
      (
        await pool.query(
          `INSERT INTO factory_bale_products
             (company_id, code, article_code, name, weight_per_bale_kg, category_id, production_price, active)
           VALUES ($1, 'E2-PROD', 'E2-ARTICLE', 'E2 Bale', '25', $2, '2.00', true) RETURNING id`,
          [ctx.companyId, category.rows[0].id]
        )
      ).rows[0].id
    );
    workerId = Number(
      (
        await pool.query(
          `INSERT INTO factory_workers (company_id, employee_code, full_name, date_joined, position, department, active)
           VALUES ($1, 'E2-W1', 'E2 Worker', '2026-01-01', 'Pressing', 'Production', true) RETURNING id`,
          [ctx.companyId]
        )
      ).rows[0].id
    );
    const position = await pool.query(
      `INSERT INTO factory_production_positions (company_id, name, active) VALUES ($1, 'E2 Pressing', true) RETURNING id`,
      [ctx.companyId]
    );
    await pool.query(
      `INSERT INTO factory_production_position_memberships (company_id, position_id, worker_id, effective_from)
       VALUES ($1, $2, $3, '2026-01-01')`,
      [ctx.companyId, position.rows[0].id, workerId]
    );
    mixBatchId = Number(
      (
        await pool.query(
          `INSERT INTO factory_mix_batches
             (company_id, batch_code, name, total_weight_kg, used_kg, cost_per_kg, total_cost, status, batch_date)
           VALUES ($1, 'E2-MIX-1', 'E2 Mix', '200', '0', '2.0000000', '400.0000000', 'ACTIVE', $2) RETURNING id`,
          [ctx.companyId, DATE]
        )
      ).rows[0].id
    );
  });
}, 300_000);

afterAll(async () => {
  const companyId = h?.ctx.companyId;
  if (companyId) {
    for (const table of [
      "factory_production_position_memberships",
      "factory_production_positions",
      "factory_bale_production_attributions",
    ]) {
      await pool.query(`DELETE FROM ${table} WHERE company_id = $1`, [companyId]).catch(() => undefined);
    }
    await pool.query("DELETE FROM factory_workers WHERE company_id = $1", [companyId]).catch(() => undefined);
  }
  await h?.close();
}, 120_000);

describe("PC offline factory floor", () => {
  it("replays a stock entry made on the PC once, with its bales filed", async () => {
    const res = await h.pc
      .post("/api/factory/stock-entry")
      .set("x-client-date", DATE)
      .send({
        erpLocationId: h.ctx.location2Id,
        entryDate: DATE,
        mixBatchId,
        items: [{ productId, quantity: 3, weightPerBale: 10, finalizedBy: workerId }],
      });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [entry] = await h.outbox();
    expect(entry.route).toBe("/api/factory/stock-entry");
    const localBales = entry.writes.filter((w) => w.table === "factory_bales" && w.op === "I");
    expect(localBales).toHaveLength(3);
    await h.deliverAll();
    const cloudBales = await pool.query(
      "SELECT count(*)::int AS n FROM factory_bales WHERE company_id = $1 AND product_id = $2",
      [h.ctx.companyId, productId]
    );
    expect(cloudBales.rows[0].n).toBe(3);
    for (const bale of localBales) expect(await h.cloudIdOf(Number(bale.key.id))).not.toBeNull();
  });

  it("adds a raw stock adjustment on the PC and removes it by its local id", async () => {
    const add = await h.pc
      .post("/api/factory/raw-stock/adjustment")
      .set("x-client-date", DATE)
      .send({ type: "ADD", kg: "50", costPerKg: "4.25", materialLabel: `${PREFIX} manual`, date: DATE });
    expect(add.status, JSON.stringify(add.body)).toBe(200);
    const [entry] = await h.outbox();
    const insert = defined(
      entry.writes.find((w) => w.table === "factory_raw_material_adjustments" && w.op === "I"),
      "insert"
    );
    expect(insert).toBeTruthy();
    const localId = Number(insert.key.id);
    await h.deliverAll();
    const cloudId = await h.cloudIdOf(localId);
    expect(cloudId).not.toBeNull();
    const cloudRow = await pool.query("SELECT kg::numeric AS kg FROM factory_raw_material_adjustments WHERE id = $1", [
      cloudId,
    ]);
    expect(Number(cloudRow.rows[0].kg)).toBe(50);

    const remove = await h.pc.delete(`/api/factory/raw-stock/adjustments/${localId}`).set("x-client-date", DATE);
    expect(remove.status, JSON.stringify(remove.body)).toBe(200);
    const [removeEntry] = await h.outbox();
    expect(removeEntry.localRefs).toEqual([localId]);
    await h.deliverAll();
    // Removed as on the PC (the route keeps the row, marked deleted).
    const gone = await pool.query(
      "SELECT 1 FROM factory_raw_material_adjustments WHERE id = $1 AND deleted_at IS NULL",
      [cloudId]
    );
    expect(gone.rows).toHaveLength(0);
  });

  it("presses and finalizes bales on the PC, and the cloud stocks the same bales", async () => {
    const pressed = await h.pc
      .post("/api/factory/pressing/create-and-print")
      .set("x-client-date", DATE)
      .send({ productId, quantity: 2, weightPerBale: 25, txDate: DATE });
    expect(pressed.status, JSON.stringify(pressed.body)).toBe(200);
    const localBaleIds = (pressed.body.bales as Array<{ id: number }>).map((bale) => bale.id);
    const finalized = await h.pc.post("/api/factory/finalize").set("x-client-date", DATE).send({
      pressingBatchId: pressed.body.pressingBatchId,
      scannedBaleIds: localBaleIds,
      erpLocationId: h.ctx.locationId,
      mixBatchId,
      txDate: DATE,
    });
    expect(finalized.status, JSON.stringify(finalized.body)).toBe(200);
    const entries = await h.outbox();
    expect(entries.map((e) => e.route)).toEqual(["/api/factory/pressing/create-and-print", "/api/factory/finalize"]);
    expect(entries[1].localRefs).toEqual(expect.arrayContaining(localBaleIds));
    await h.deliverAll();
    const cloudIds = await Promise.all(localBaleIds.map((id) => h.cloudIdOf(id)));
    expect(cloudIds.every((id) => id !== null)).toBe(true);
    const cloud = await pool.query(
      "SELECT count(*)::int AS n FROM factory_bales WHERE id = ANY($1) AND finalized_at IS NOT NULL",
      [cloudIds]
    );
    expect(cloud.rows[0].n).toBe(2);
  });

  it("creates and edits a Production voucher on the PC (ERP stock adjustment)", async () => {
    const created = await h.pc
      .post("/api/stock-adjustments")
      .set("x-client-date", DATE)
      .send({
        voucher: { voucherDate: DATE },
        locationId: h.ctx.locationId,
        adjustmentType: "Production",
        notes: `${PREFIX} production`,
        items: [{ stockItemId: h.ctx.stockItemIds[0], quantity: "3", rate: "2.00" }],
      });
    expect(created.status, JSON.stringify(created.body)).toBeLessThan(300);
    const [entry] = await h.outbox();
    const voucherInsert = defined(
      entry.writes.find((w) => w.table === "vouchers" && w.op === "I"),
      "voucherInsert"
    );
    expect(voucherInsert).toBeTruthy();
    const localVoucherId = Number(voucherInsert.key.id);
    await h.deliverAll();
    const cloudVoucherId = await h.cloudIdOf(localVoucherId);
    const cloud = await pool.query("SELECT voucher_type FROM vouchers WHERE id = $1", [cloudVoucherId]);
    expect(cloud.rows[0].voucher_type).toBe("Production");

    const edited = await h.pc
      .patch(`/api/vouchers/${localVoucherId}/adjustment`)
      .set("x-client-date", DATE)
      .send({
        voucherDate: DATE,
        description: `${PREFIX} production edited`,
        locationId: h.ctx.locationId,
        items: [{ stockItemId: h.ctx.stockItemIds[0], quantity: "4", rate: "2.00" }],
      });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    const [editEntry] = await h.outbox();
    expect(editEntry.localRefs).toContain(localVoucherId);
    await h.deliverAll();
    const after = await pool.query("SELECT total_amount::numeric AS t FROM vouchers WHERE id = $1", [cloudVoucherId]);
    expect(Number(after.rows[0].t)).toBe(8);
  });
});
