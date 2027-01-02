import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = "dblsticker";
const URL = "/api/factory/non-bale-priority-items";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let productId: number;
let deletedId: number;
let otherCompanyId: number;
let otherProductId: number;
let colorProductId: number;
let plainProductId: number;

async function setRole(role: string) {
  await pool.query("UPDATE user_company_roles SET role = $1 WHERE user_id = $2 AND company_id = $3", [
    role,
    ctx.userId,
    ctx.companyId,
  ]);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
}

async function addProduct(companyId: number, code: string) {
  const result = await pool.query<{ id: number }>(
    "INSERT INTO factory_bale_products (company_id, code, name, production_price) VALUES ($1, $2, $2, 4) RETURNING id",
    [companyId, code]
  );
  return result.rows[0].id;
}

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  await pool.query("UPDATE companies SET company_type = 'factory' WHERE id = $1", [ctx.companyId]);
  await pool.query("UPDATE user_company_roles SET role = 'Admin' WHERE user_id = $1 AND company_id = $2", [
    ctx.userId,
    ctx.companyId,
  ]);
  agent = request.agent(ctx.app);
  expect(
    (await agent.post("/api/auth/login").send({ username: `${PREFIX}_testuser`, password: "testpassword123" })).status
  ).toBe(200);
  await setRole("Admin");
  productId = await addProduct(ctx.companyId, "DBL-A");
  colorProductId = await addProduct(ctx.companyId, "DBL-COLOR");
  plainProductId = await addProduct(ctx.companyId, "DBL-PLAIN");
  await pool.query(
    "INSERT INTO factory_label_design_colors (company_id, slug, label, color_hex) VALUES ($1, 'no-bale', 'No Bale', '#222222')",
    [ctx.companyId]
  );
  await pool.query("UPDATE factory_bale_products SET label_design_color = 'no-bale' WHERE id = $1", [colorProductId]);
  deletedId = await addProduct(ctx.companyId, "DBL-DELETED");
  await pool.query("UPDATE factory_bale_products SET deleted_at = NOW() WHERE id = $1", [deletedId]);
  const other = await pool.query<{ id: number }>(
    "INSERT INTO companies (code, name, base_currency, company_type) VALUES ('DBLSTICKERALT', 'dblsticker-other', 'USD', 'factory') RETURNING id"
  );
  otherCompanyId = other.rows[0].id;
  otherProductId = await addProduct(otherCompanyId, "DBL-B");
  await pool.query("INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')", [
    ctx.userId,
    otherCompanyId,
  ]);
}, 120000);

afterAll(async () => {
  if (otherCompanyId) {
    await pool.query("DELETE FROM user_company_roles WHERE company_id = $1", [otherCompanyId]);
    await pool.query("DELETE FROM factory_bale_products WHERE company_id = $1", [otherCompanyId]);
    await pool.query("DELETE FROM factory_settings WHERE company_id = $1", [otherCompanyId]);
    await pool.query("DELETE FROM companies WHERE id = $1", [otherCompanyId]);
  }
  if (ctx) {
    await pool.query("DELETE FROM canonical_stock_movement_audit WHERE company_id = $1", [ctx.companyId]);
    await pool.query("DELETE FROM canonical_stock_movement_requests WHERE company_id = $1", [ctx.companyId]);
    await pool.query("DELETE FROM canonical_stock_movements WHERE company_id = $1", [ctx.companyId]);
    await pool.query("DELETE FROM factory_priority_scan_history WHERE company_id = $1", [ctx.companyId]);
    await pool.query(
      "DELETE FROM factory_bale_production_attributions WHERE bale_id IN (SELECT id FROM factory_bales WHERE company_id = $1)",
      [ctx.companyId]
    );
    await pool.query("DELETE FROM factory_bales WHERE company_id = $1", [ctx.companyId]);
    await pool.query("DELETE FROM factory_bale_sequences WHERE company_id = $1", [ctx.companyId]);
    await pool.query("DELETE FROM factory_label_design_colors WHERE company_id = $1", [ctx.companyId]);
    await pool.query("DELETE FROM factory_bale_products WHERE company_id = $1", [ctx.companyId]);
  }
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60000);

describe("Double sticker item selection", () => {
  it("defaults empty, persists per company and leaves the priority list alone", async () => {
    const initial = await agent.get(URL);
    expect(initial.status).toBe(200);
    expect(initial.body).toMatchObject({ doubleStickerIds: [], canEdit: true });
    expect(initial.body.products.map((product: { id: number }) => product.id)).toContain(productId);
    expect(initial.body.products.map((product: { id: number }) => product.id)).not.toContain(deletedId);
    expect((await agent.put(URL).send({ selectedIds: [productId] })).status).toBe(200);
    expect((await agent.put(URL).send({ doubleStickerIds: [productId, productId] })).body).toEqual({
      doubleStickerIds: [productId],
    });
    expect((await agent.get(URL)).body).toMatchObject({
      selectedIds: [productId],
      doubleStickerIds: [productId],
    });
    const stored = await pool.query("SELECT extra_settings FROM factory_settings WHERE company_id = $1", [
      ctx.companyId,
    ]);
    expect(stored.rows[0].extra_settings).toMatchObject({
      nonBalePriorityProductIds: [productId],
      doubleStickerProductIds: [productId],
    });
    expect((await agent.put("/api/factory/settings").send({ doubleStickerProductIds: [] })).status).toBe(403);
    expect((await agent.put("/api/factory/settings").send({ dashboardEnabled: false })).status).toBe(200);
    expect((await agent.get(URL)).body.doubleStickerIds).toEqual([productId]);
  });

  it("rejects malformed, foreign and deleted items without changing the selection", async () => {
    for (const body of [
      {},
      { doubleStickerIds: [0] },
      { doubleStickerIds: [1.5] },
      { doubleStickerIds: [2147483648] },
      { doubleStickerIds: [deletedId] },
      { doubleStickerIds: [otherProductId] },
      { selectedIds: [], doubleStickerIds: [] },
    ]) {
      expect((await agent.put(URL).send(body)).status).toBe(400);
    }
    expect((await agent.get(URL)).body.doubleStickerIds).toEqual([productId]);
    expect((await agent.post("/api/auth/set-company").send({ companyId: otherCompanyId })).status).toBe(200);
    try {
      expect((await agent.get(URL)).body.doubleStickerIds).toEqual([]);
      expect((await agent.put(URL).send({ doubleStickerIds: [productId] })).status).toBe(400);
    } finally {
      expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
    }
    expect((await agent.get(URL)).body.doubleStickerIds).toEqual([productId]);
  });

  it("saves company-scoped exceptions separately from priority settings", async () => {
    const rules = { doubleStickerIds: [], doubleStickerColorSlugs: [null], doubleStickerExcludedIds: [productId] };
    expect((await agent.put(URL).send(rules)).status).toBe(200);
    expect((await agent.get(URL)).body).toMatchObject(rules);
    expect((await agent.put(URL).send({ ...rules, doubleStickerExcludedIds: [otherProductId] })).status).toBe(400);
    expect((await agent.put("/api/factory/settings").send({ doubleStickerExcludedIds: [] })).status).toBe(403);
    expect(
      (await agent.put(URL).send({ ...rules, doubleStickerExcludedIds: [], doubleStickerColorSlugs: [] })).status
    ).toBe(200);
  });

  it("persists color rules and keeps mixed-count stock, references and accounting independent of stickers", async () => {
    expect((await agent.get(URL)).body.labelColors).toEqual(
      expect.arrayContaining([expect.objectContaining({ slug: "no-bale", label: "No Bale" })])
    );
    const saved = await agent.put(URL).send({
      doubleStickerIds: [productId, colorProductId],
      doubleStickerColorSlugs: ["no-bale", "no-bale"],
    });
    expect(saved.status).toBe(200);
    expect(saved.body.doubleStickerColorSlugs).toEqual(["no-bale"]);
    expect((await agent.put(URL).send({ doubleStickerIds: [], doubleStickerColorSlugs: ["unknown"] })).status).toBe(
      400
    );
    expect((await agent.put("/api/factory/settings").send({ doubleStickerColorSlugs: [] })).status).toBe(403);
    const futureId = await addProduct(ctx.companyId, "DBL-FUTURE");
    await pool.query("UPDATE factory_bale_products SET label_design_color = 'no-bale' WHERE id = $1", [futureId]);
    const result = await agent.post("/api/factory/stock-entry").send({
      erpLocationId: ctx.locationId,
      items: [productId, colorProductId, plainProductId, futureId].map((id) => ({
        productId: id,
        qty: 1,
        weightPerBaleKg: 25,
      })),
    });
    expect(result.status).toBe(200);
    expect(result.body.bales).toHaveLength(4);
    const bales = result.body.bales as {
      id: number;
      productId: number;
      stickerCopies: number;
      referenceNumber: string;
    }[];
    expect(bales.map((bale) => [bale.productId, bale.stickerCopies])).toEqual([
      [productId, 2],
      [colorProductId, 2],
      [plainProductId, 1],
      [futureId, 2],
    ]);
    expect(bales.reduce((count, bale) => count + bale.stickerCopies, 0)).toBe(7);
    expect(result.body.totalWeight).toBe(100);
    expect(new Set(bales.map((bale) => bale.id)).size).toBe(4);
    expect(new Set(bales.map((bale) => bale.referenceNumber)).size).toBe(4);
    expect(bales.every((bale) => /^REF\d+$/.test(bale.referenceNumber))).toBe(true);

    const stored = await pool.query(
      `SELECT id, reference_number, weight_kg, total_cost
       FROM factory_bales WHERE company_id = $1 ORDER BY id`,
      [ctx.companyId]
    );
    expect(
      stored.rows.map((row) => [row.id, row.reference_number, Number(row.weight_kg), Number(row.total_cost)])
    ).toEqual(bales.map((bale) => [bale.id, bale.referenceNumber, 25, 4]));
    const mirror = await pool.query(
      `SELECT s.code, i.quantity, i.total_value
       FROM inventory i JOIN stock_items s ON s.id = i.stock_item_id
       WHERE i.company_id = $1 AND i.location_id = $2 AND s.code LIKE 'DBL-%'
       ORDER BY s.code`,
      [ctx.companyId, ctx.locationId]
    );
    expect(mirror.rows.map((row) => [row.code, Number(row.quantity), Number(row.total_value)])).toEqual([
      ["DBL-A", 1, 0],
      ["DBL-COLOR", 1, 0],
      ["DBL-FUTURE", 1, 0],
      ["DBL-PLAIN", 1, 0],
    ]);
    const journal = await pool.query(
      `SELECT quantity_delta, unit_cost, source_id FROM canonical_stock_movements
       WHERE company_id = $1 AND source_type = 'factory-stock-entry' ORDER BY id`,
      [ctx.companyId]
    );
    expect(journal.rows).toHaveLength(4);
    expect(journal.rows.every((row) => Number(row.quantity_delta) === 1 && Number(row.unit_cost) === 0)).toBe(true);
    expect(new Set(journal.rows.map((row) => row.source_id))).toEqual(
      new Set([String(Math.min(...bales.map((bale) => bale.id)))])
    );
    const daybook = await pool.query(
      `SELECT amount_usd, amount_currency, meta_json FROM factory_daybook_entries
       WHERE company_id = $1 AND tx_type = 'BALE_STOCK_ENTRY'`,
      [ctx.companyId]
    );
    expect(daybook.rows).toHaveLength(1);
    expect(Number(daybook.rows[0].amount_usd)).toBe(16);
    expect(Number(daybook.rows[0].amount_currency)).toBe(16);
    expect(
      JSON.parse(daybook.rows[0].meta_json).bales.map((bale: { id: number; ref: string }) => [bale.id, bale.ref])
    ).toEqual(bales.map((bale) => [bale.id, bale.referenceNumber]));

    // Changing the selection must not mutate existing production/stock/financial evidence.
    expect((await agent.put(URL).send({ doubleStickerIds: [], doubleStickerColorSlugs: [] })).status).toBe(200);
    const unchanged = await pool.query(
      `SELECT id, reference_number, weight_kg, total_cost
       FROM factory_bales WHERE company_id = $1 ORDER BY id`,
      [ctx.companyId]
    );
    expect(unchanged.rows).toEqual(stored.rows);
    const unchangedDaybook = await pool.query(
      "SELECT count(*)::int AS count FROM factory_daybook_entries WHERE company_id = $1 AND tx_type = 'BALE_STOCK_ENTRY'",
      [ctx.companyId]
    );
    expect(unchangedDaybook.rows[0].count).toBe(1);
    const unchangedJournal = await pool.query(
      "SELECT count(*)::int AS count FROM canonical_stock_movements WHERE company_id = $1 AND source_type = 'factory-stock-entry'",
      [ctx.companyId]
    );
    expect(unchangedJournal.rows[0].count).toBe(4);
    const single = await agent.post("/api/factory/stock-entry").send({
      erpLocationId: ctx.locationId,
      items: [{ productId: colorProductId, qty: 1, weightPerBaleKg: 25 }],
    });
    expect(single.status).toBe(200);
    expect(single.body.bales).toHaveLength(1);
    expect(single.body.bales[0].stickerCopies).toBe(1);
    expect(bales.map((bale) => bale.referenceNumber)).not.toContain(single.body.bales[0].referenceNumber);
    expect(single.body.totalWeight).toBe(25);
    const nextMirror = await pool.query(
      `SELECT i.quantity, i.total_value FROM inventory i JOIN stock_items s ON s.id = i.stock_item_id
       WHERE i.company_id = $1 AND i.location_id = $2 AND s.code = 'DBL-COLOR'`,
      [ctx.companyId, ctx.locationId]
    );
    expect(Number(nextMirror.rows[0].quantity)).toBe(2);
    expect(Number(nextMirror.rows[0].total_value)).toBe(0);
    expect(
      (
        await agent
          .put(URL)
          .send({ doubleStickerIds: [productId, colorProductId], doubleStickerColorSlugs: ["no-bale"] })
      ).status
    ).toBe(200);
    expect((await agent.post("/api/auth/set-company").send({ companyId: otherCompanyId })).status).toBe(200);
    try {
      expect((await agent.get(URL)).body.doubleStickerColorSlugs).toEqual([]);
      expect((await agent.put(URL).send({ doubleStickerIds: [], doubleStickerColorSlugs: ["no-bale"] })).status).toBe(
        400
      );
    } finally {
      expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
    }
    expect((await agent.get(URL)).body.doubleStickerColorSlugs).toEqual(["no-bale"]);
  }, 60000);

  it("only permits Admin or Developer to change the selection and can clear it", async () => {
    try {
      for (const role of ["Manager", "Owner"]) {
        await setRole(role);
        // Factory Settings belongs to Admin and Developer, so other roles cannot open the list either.
        const read = await agent.get(URL);
        expect(read.status).toBe(403);
        expect(read.body).toMatchObject({ code: "FACTORY_ROLE_ACCESS_DENIED" });
        expect((await agent.put(URL).send({ doubleStickerIds: [], doubleStickerColorSlugs: [] })).status).toBe(403);
      }
      await setRole("Developer");
      expect((await agent.put(URL).send({ doubleStickerIds: [], doubleStickerColorSlugs: [] })).status).toBe(200);
      expect((await agent.get(URL)).body).toMatchObject({
        selectedIds: [productId],
        doubleStickerIds: [],
        doubleStickerColorSlugs: [],
      });
    } finally {
      await setRole("Admin");
    }
  });
});
