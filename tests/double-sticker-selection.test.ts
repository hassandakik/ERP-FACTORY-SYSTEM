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
    const stored = await pool.query("SELECT extra_settings FROM factory_settings WHERE company_id = $1", [ctx.companyId]);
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

  it("persists color rules and detects the number of stickers for newly created bales", async () => {
    expect((await agent.get(URL)).body.labelColors).toEqual(
      expect.arrayContaining([expect.objectContaining({ slug: "no-bale", label: "No Bale" })])
    );
    const saved = await agent.put(URL).send({
      doubleStickerIds: [productId, colorProductId],
      doubleStickerColorSlugs: ["no-bale", "no-bale"],
    });
    expect(saved.status).toBe(200);
    expect(saved.body.doubleStickerColorSlugs).toEqual(["no-bale"]);
    expect((await agent.put(URL).send({ doubleStickerIds: [], doubleStickerColorSlugs: ["unknown"] })).status).toBe(400);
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
    expect(result.body.bales.map((bale: { productId: number; stickerCopies: number }) =>
      [bale.productId, bale.stickerCopies]
    )).toEqual([[productId, 2], [colorProductId, 2], [plainProductId, 1], [futureId, 2]]);
    expect((await agent.post("/api/auth/set-company").send({ companyId: otherCompanyId })).status).toBe(200);
    try {
      expect((await agent.get(URL)).body.doubleStickerColorSlugs).toEqual([]);
      expect((await agent.put(URL).send({ doubleStickerIds: [], doubleStickerColorSlugs: ["no-bale"] })).status).toBe(400);
    } finally {
      expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
    }
    expect((await agent.get(URL)).body.doubleStickerColorSlugs).toEqual(["no-bale"]);
  }, 60000);

  it("only permits Admin or Developer to change the selection and can clear it", async () => {
    try {
      for (const role of ["Manager", "Owner"]) {
        await setRole(role);
        expect((await agent.get(URL)).body.canEdit).toBe(false);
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
