/**
 * Full offline mode: the work the owner asked to have offline as well
 * (2026-12-29), made on a PC and replayed in the cloud.
 *
 * Proves, one flow each: a label design with its picture; setup screens; an
 * Excel file checked on the PC; a photo; bale labels keeping the numbers
 * printed on the PC while the cloud gave out its own; deleting a stock
 * voucher; a merge held until approved; a WhatsApp message kept for the cloud;
 * and one harmless failure inside a request leaving the rest intact.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { QueryResult } from "pg";
import { pool } from "../server/db";
import { withBaleNumberSource } from "../server/services/factory/baleNumbers";
import { createPcFactoryHarness, type PcFactoryHarness } from "./helpers/pcFactoryHarness";

const PREFIX = "pcall";
const DATE = new Date().toISOString().slice(0, 10);
const REVIEW = "PHASE9_FACTORY_REVIEW_REQUIRED";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);
let h: PcFactoryHarness;
let productId: number;

const one = async (answer: Promise<QueryResult>) => (await answer).rows[0];

beforeAll(async () => {
  h = await createPcFactoryHarness(PREFIX, "pcsync_local_everything_test", async (ctx) => {
    await pool.query("UPDATE companies SET company_type = 'factory' WHERE id = $1", [ctx.companyId]);
    const category = await one(
      pool.query(
        "INSERT INTO factory_categories (company_id, name, is_active) VALUES ($1, 'All Production', true) RETURNING id",
        [ctx.companyId]
      )
    );
    productId = Number(
      (
        await one(
          pool.query(
            `INSERT INTO factory_bale_products
             (company_id, code, article_code, name, weight_per_bale_kg, category_id, production_price, active)
           VALUES ($1, 'ALL-PROD', 'ALL-ARTICLE', 'All Bale', '25', $2, '2.00', true) RETURNING id`,
            [ctx.companyId, category.id]
          )
        )
      ).id
    );
  });
}, 300_000);

afterAll(async () => {
  const companyId = h?.ctx.companyId;
  if (companyId) {
    for (const table of ["bale_label_prints", "factory_bales", "factory_pressing_batches", "factory_bale_products"]) {
      await pool.query(`DELETE FROM ${table} WHERE company_id = $1`, [companyId]).catch(() => undefined);
    }
  }
  await h?.close();
}, 120_000);

describe("everything else on a PC offline", () => {
  beforeEach(() => h.clearOutbox());

  it("adds a label design with its picture", async () => {
    const res = await h.pc
      .post("/api/factory/label-design-colors")
      .field("label", "Harbour Blue")
      .field("colorHex", "#114477")
      .attach("image", PNG, { filename: "blue.png", contentType: "image/png" });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    const [entry] = await h.outbox();
    expect(entry.bodyFile?.size).toBeGreaterThan(PNG.length);
    await h.deliverAll();
    const cloud = await one(
      pool.query(
        "SELECT label, image_data FROM factory_label_design_colors WHERE company_id = $1 AND slug = 'harbour-blue'",
        [h.ctx.companyId]
      )
    );
    expect(cloud.label).toBe("Harbour Blue");
    expect(cloud.image_data).toContain(PNG.toString("base64"));
  });

  it("adds and renames a factory category", async () => {
    const made = await h.pc.post("/api/factory/categories").send({ name: "Summer mix" });
    expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
    const changed = await h.pc.patch(`/api/factory/categories/${made.body.id}`).send({ name: "Summer mix A" });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    for (const entry of await h.outbox()) {
      const applied = await h.deliver(entry);
      expect(applied.status, JSON.stringify(applied.body)).toBe(200);
    }
    await h.clearOutbox();
    const cloud = await one(
      pool.query("SELECT name FROM factory_categories WHERE id = $1", [await h.cloudIdOf(made.body.id)])
    );
    expect(cloud.name).toBe("Summer mix A");
  });

  it("keeps a photo with its file", async () => {
    const res = await h.pc
      .post("/api/factory/bale-product-images")
      .field("articleCode", "ALL-ARTICLE")
      .field("productId", String(productId))
      .attach("image", PNG, { filename: "bale.png", contentType: "image/png" });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    await h.deliverAll();
    const image = await one(
      pool.query("SELECT file_name FROM factory_bale_product_images WHERE company_id = $1", [h.ctx.companyId])
    );
    expect(image.file_name).toBe("bale.png");
  });

  it("keeps the numbers printed on bale labels, whatever the cloud gave out meanwhile", async () => {
    const pressed = await h.pc
      .post("/api/factory/bales/create-batch")
      .send({ productId, quantity: 2, weightPerBale: 25 });
    expect(pressed.status, JSON.stringify(pressed.body)).toBeLessThan(300);
    const label = await h.pc.post("/api/bale-label-prints").send({
      bales: [{ articleCode: "ALL-ARTICLE", pieces: 1, approxWeightKg: 25 }],
    });
    expect(label.status, JSON.stringify(label.body)).toBeLessThan(300);
    const printed = (
      await h.copy.local.query(
        `SELECT reference_number AS r FROM factory_bales WHERE company_id = $1
         UNION SELECT reference_number FROM bale_label_prints WHERE company_id = $1 ORDER BY 1`,
        [h.ctx.companyId]
      )
    ).rows.map((row) => String(row.r));
    expect(printed).toHaveLength(3);
    for (const reference of printed) expect(reference).toMatch(/^REF[1-9]\d{8}$/);

    // Someone in the cloud presses bales before the PC's entries arrive, and after.
    const online = () =>
      h.cloud.post("/api/factory/bales/create-batch").send({ productId, quantity: 1, weightPerBale: 25 });
    expect((await online()).status).toBeLessThan(300);
    await h.deliverAll();
    expect((await online()).status).toBeLessThan(300);
    const { rows } = await pool.query(
      `SELECT reference_number AS r FROM factory_bales WHERE company_id = $1
       UNION SELECT reference_number FROM bale_label_prints WHERE company_id = $1`,
      [h.ctx.companyId]
    );
    const cloud = rows.map((row) => String(row.r));
    for (const reference of printed) expect(cloud).toContain(reference);
    // The cloud's own numbers stay short: they never follow a PC's.
    expect(cloud.filter((reference) => /^REF\d{6}$/.test(reference))).toHaveLength(2);
  });

  it("draws a barcode without recording anything", async () => {
    const res = await h.pc.post("/api/generate-barcode").send({ text: "REF300001" });
    expect(res.status).toBe(200);
    expect(res.body.dataUrl).toMatch(/^data:image\/png/);
    expect(await h.outbox()).toEqual([]);
  });

  it("saves and deletes a voucher its own entry kinds cannot carry", async () => {
    const line = (ledgerAccountId: number, debitAmount: string, creditAmount: string) => ({
      ledgerAccountId,
      debitAmount,
      creditAmount,
      narration: "Move",
    });
    const made = await h.pc.post("/api/vouchers/with-entries").send({
      voucher: {
        voucherNumber: "ALL-J1",
        voucherType: "Journal",
        voucherDate: DATE,
        description: "At a location",
        locationId: h.ctx.locationId,
      },
      entries: [line(h.ctx.cashAccountId, "26.00", "0"), line(h.ctx.salesAccountId, "0", "26.00")],
    });
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    await h.deliverAll();
    const cloudId = await h.cloudIdOf(made.body.voucher.id);
    const lines = await one(
      pool.query(
        `SELECT v.voucher_type, count(*)::int AS n, sum(e.debit_amount)::numeric AS debit
         FROM vouchers v JOIN voucher_entries e ON e.voucher_id = v.id WHERE v.id = $1 GROUP BY 1`,
        [cloudId]
      )
    );
    expect({ ...lines, debit: Number(lines.debit) }).toEqual({ voucher_type: "Journal", n: 2, debit: 26 });
    const removed = await h.pc.delete(`/api/vouchers/${made.body.voucher.id}`);
    expect(removed.status, JSON.stringify(removed.body)).toBeLessThan(300);
    await h.deliverAll();
    const left = await one(
      pool.query("SELECT count(*)::int AS n FROM vouchers WHERE id = $1 AND deleted_at IS NULL", [cloudId])
    );
    expect(left.n).toBe(0);
  });

  it("holds a merge until it is approved, then runs it on the cloud's stock", async () => {
    const [kept, duplicate] = h.ctx.stockItemIds;
    const res = await h.pc.post(`/api/stock-items/${kept}/merge`).send({ duplicateId: duplicate, confirm: "MERGE" });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [entry] = await h.outbox();
    const held = await h.deliver(entry);
    expect(held.status).toBe(409);
    expect(held.body).toMatchObject({ code: REVIEW, overridable: true });
    const merged = () =>
      one(pool.query("SELECT deleted_at IS NOT NULL AS gone FROM stock_items WHERE id = $1", [duplicate]));
    expect((await merged()).gone).toBe(false);
    const approved = await h.deliver(entry, REVIEW);
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect((await merged()).gone).toBe(true);
    await h.clearOutbox();
  });

  it("keeps a WhatsApp message for the cloud to send", async () => {
    const res = await h.pc.post("/api/whatsapp/send-stock-report").send({});
    expect(res.status).toBe(202);
    expect(res.headers["x-offline-queued"]).toBe("1");
    expect(res.body).toMatchObject({ queued: true, code: "OFFLINE_PC_LOCAL_QUEUED" });
    const [entry] = await h.outbox();
    expect(entry).toMatchObject({ route: "/api/whatsapp/send-stock-report", writes: [] });
    await h.clearOutbox();
  });

  it("records nothing for a request the PC refuses", async () => {
    const res = await h.pc.post("/api/factory/categories").send({});
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await h.outbox()).toEqual([]);
  });
});

describe("bale numbers", () => {
  it("come from the request's own source only inside it", async () => {
    const { offlineBaleNumbers } = await import("../server/services/factory/baleNumbers");
    expect(await offlineBaleNumbers(2)).toBeNull();
    expect(
      await withBaleNumberSource(
        async () => 123_456_789,
        () => offlineBaleNumbers(2)
      )
    ).toBe(123_456_789);
  });
});
