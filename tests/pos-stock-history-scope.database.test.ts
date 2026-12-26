/** Stock movement of an item: which shops each role may open, and that POS sees quantities without costs. */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const PREFIX = "poshistscope";
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;

/** Changes the stored role. The default shop stays the first one. */
const storeRole = (role: string) =>
  pool.query("UPDATE user_company_roles SET role = $1, assigned_location_id = $2 WHERE user_id = $3", [
    role,
    ctx.locationId,
    ctx.userId,
  ]);

async function signInAs(role: string) {
  await storeRole(role);
  agent = request.agent(ctx.app);
  const login = await agent
    .post("/api/auth/login")
    .send({ username: `${PREFIX}_testuser`, password: "testpassword123" });
  expect(login.status).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);
}

const history = (locationId: number, itemId = ctx.stockItemIds[0]) =>
  agent.get(`/api/locations/${locationId}/stock-items/${itemId}/monthly-summary`);

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  // The seed grants every named permission; an ordinary POS user has none.
  await pool.query("DELETE FROM user_security_permissions WHERE user_id = $1", [ctx.userId]);
  await pool.query("UPDATE stock_items SET opening_rate = 15 WHERE id = $1", [ctx.stockItemIds[0]]);
  for (const shop of [ctx.locationId, ctx.location2Id])
    await pool.query(
      "INSERT INTO user_locations (user_id, company_id, location_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
      [ctx.userId, ctx.companyId, shop]
    );
}, 120_000);

afterAll(async () => {
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60_000);

describe("stock movement at an additional assigned POS location", () => {
  it("opens the second shop for POS without showing costs", async () => {
    await signInAs("POS");
    const { status, body } = await history(ctx.location2Id);
    expect(status).toBe(200);
    expect(body).toMatchObject({ costVisible: false, location: { id: ctx.location2Id } });
    expect(body.stockItem).toMatchObject({ id: ctx.stockItemIds[0] });
    expect(body.stockItem).not.toHaveProperty("openingRate");
    expect(body.monthlyData).toHaveLength(12);
  });

  it("refuses POS a shop that is not assigned, and an unknown item", async () => {
    await pool.query("DELETE FROM user_locations WHERE user_id = $1 AND location_id = $2", [
      ctx.userId,
      ctx.locationId,
    ]);
    await signInAs("POS");
    expect((await history(ctx.locationId)).status).toBe(403);
    expect((await history(ctx.location2Id, 2147483647)).status).toBe(404);
  });

  it("keeps a Manager in the default shop, with costs", async () => {
    await signInAs("Manager");
    const own = await history(ctx.locationId);
    expect(own.status).toBe(200);
    expect(own.body.stockItem.openingRate).toBe("15.00");
    expect((await history(ctx.location2Id)).status).toBe(403);
  });

  it("refuses a session whose role no longer matches the stored one", async () => {
    await signInAs("Manager");
    await storeRole("POS");
    expect((await history(ctx.location2Id)).status).toBe(403);
  });

  it("refuses another company's item", async () => {
    const other = await pool.query<{ id: number }>(
      "INSERT INTO companies (code, name, base_currency) VALUES ('POSHISTALT', $1, 'USD') RETURNING id",
      [`${PREFIX}_other`]
    );
    const item = await pool.query<{ id: number }>(
      "INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, 'POSHIST-X', 'Other item', 'PCS') RETURNING id",
      [other.rows[0].id]
    );
    try {
      await signInAs("POS");
      expect((await history(ctx.location2Id, item.rows[0].id)).status).toBe(404);
    } finally {
      await pool.query("DELETE FROM stock_items WHERE id = $1", [item.rows[0].id]);
      await pool.query("DELETE FROM companies WHERE id = $1", [other.rows[0].id]);
    }
  });
});
