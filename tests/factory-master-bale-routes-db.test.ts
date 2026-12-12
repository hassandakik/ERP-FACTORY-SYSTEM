/**
 * Master bale HTTP routes against the real database
 * (server/services/factory/masterBaleManagement.ts).
 *
 * Covers the role and assigned-location refusals, the inactive product and
 * location refusals (nothing inserted), every list filter including the
 * escaped search pattern and remaining-weight arithmetic, and edits that do and
 * do not change audited metadata.
 */
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";

const TEST_PREFIX = "mbaledb";

let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let productId: number;
let inactiveProductId: number;
let inactiveLocationId: number;

async function setRole(fields: { role?: string; assigned?: number | null; viewOnly?: boolean }) {
  await pool.query(
    `UPDATE user_company_roles
        SET role = COALESCE($3, role), assigned_location_id = $4, pos_view_only = $5
      WHERE user_id = $1 AND company_id = $2`,
    [ctx.userId, ctx.companyId, fields.role ?? null, fields.assigned ?? null, fields.viewOnly ?? false]
  );
}

async function masterCount(): Promise<number> {
  const result = await pool.query<{ n: string }>(
    "SELECT COUNT(*)::text AS n FROM factory_master_bales WHERE company_id = $1",
    [ctx.companyId]
  );
  return Number(result.rows[0].n);
}

async function auditCount(recordId: number): Promise<number> {
  const result = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM audit_log
      WHERE company_id = $1 AND table_name = 'factory_master_bales' AND record_id = $2 AND action = 'update'`,
    [ctx.companyId, recordId]
  );
  return Number(result.rows[0].n);
}

function create(body: Record<string, unknown>) {
  return agent.post("/api/factory/master-bales").send({
    expectedCompanyId: ctx.companyId,
    productId,
    locationId: ctx.locationId,
    originalWeightKg: "100.000",
    businessDate: "2026-11-20",
    ...body,
  });
}

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  await pool.query("UPDATE companies SET company_type = 'factory' WHERE id = $1", [ctx.companyId]);
  agent = request.agent(ctx.app);
  const login = await agent
    .post("/api/auth/login")
    .send({ username: `${TEST_PREFIX}_testuser`, password: "testpassword123" });
  expect(login.status).toBe(200);
  expect((await agent.post("/api/auth/set-company").send({ companyId: ctx.companyId })).status).toBe(200);

  const products = await pool.query<{ id: number }>(
    `INSERT INTO factory_bale_products (company_id, code, name, active)
     VALUES ($1, $2, 'Mixed 50% Cotton', true), ($1, $3, 'Retired Product', false) RETURNING id`,
    [ctx.companyId, `${TEST_PREFIX}-P1`, `${TEST_PREFIX}-P2`]
  );
  [productId, inactiveProductId] = products.rows.map((row) => row.id);
  const location = await pool.query<{ id: number }>(
    "INSERT INTO locations (company_id, code, name, active) VALUES ($1, $2, $3, false) RETURNING id",
    [ctx.companyId, `${TEST_PREFIX}-CLOSED`, `${TEST_PREFIX} closed yard`]
  );
  inactiveLocationId = location.rows[0].id;
});

afterAll(async () => {
  // Master bales and REF SACs refuse hard deletes; teardown runs as the database
  // superuser and switches triggers off for this one transaction (as
  // tests/helpers/auditLogCleanup.ts does for audit_log).
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL session_replication_role = replica");
    await client.query("DELETE FROM factory_ref_sacs WHERE company_id = $1", [ctx.companyId]);
    await client.query("DELETE FROM factory_master_bales WHERE company_id = $1", [ctx.companyId]);
    await client.query("DELETE FROM factory_bale_products WHERE company_id = $1", [ctx.companyId]);
    await client.query("COMMIT");
  } finally {
    client.release();
  }
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
});

describe("master bale access refusals", () => {
  it("refuses a stale company, a non-manager role and a view-only writer without writing", async () => {
    const stale = await create({ expectedCompanyId: ctx.companyId + 100000 });
    expect(stale.status).toBe(409);

    await setRole({ role: "Sales" });
    const sales = await agent.get("/api/factory/master-bales").query({ expectedCompanyId: ctx.companyId });
    expect(sales.status).toBe(403);

    await setRole({ role: "Admin", viewOnly: true });
    expect((await create({})).status).toBe(403);
    const options = await agent.get("/api/factory/master-bales/options").query({ expectedCompanyId: ctx.companyId });
    expect(options.status).toBe(200);
    expect(options.body.canManage).toBe(false);

    await setRole({ role: "Admin" });
    expect(await masterCount()).toBe(0);
  });

  it("confines an assigned-location user to that location for options, creates and lists", async () => {
    await setRole({ role: "Admin", assigned: ctx.locationId });
    const options = await agent.get("/api/factory/master-bales/options").query({ expectedCompanyId: ctx.companyId });
    expect(options.status).toBe(200);
    expect(options.body.locations.map((row: { id: number }) => row.id)).toEqual([ctx.locationId]);
    expect(options.body.products.map((row: { id: number }) => row.id)).toEqual([productId]);
    expect(options.body.canManage).toBe(true);

    const outside = await create({ locationId: ctx.location2Id });
    expect(outside.status).toBe(403);
    const list = await agent
      .get("/api/factory/master-bales")
      .query({ expectedCompanyId: ctx.companyId, locationId: ctx.location2Id });
    expect(list.status).toBe(403);
    expect(await masterCount()).toBe(0);
    await setRole({ role: "Admin" });
  });

  it("refuses inactive products and inactive locations without inserting", async () => {
    const product = await create({ productId: inactiveProductId });
    expect(product.status).toBe(400);
    expect(product.body.message).toMatch(/active product/);
    const location = await create({ locationId: inactiveLocationId });
    expect(location.status).toBe(400);
    expect(location.body.message).toMatch(/active location/);
    expect(await masterCount()).toBe(0);
  });
});

describe("master bale create, list and edit", () => {
  let firstId: number;
  let secondId: number;

  it("creates bales with and without notes", async () => {
    const first = await create({ notes: "Truck 7", originalWeightKg: "100.500" });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      referenceNumber: `MB-${first.body.id}`,
      notes: "Truck 7",
      originalWeightKg: "100.500",
    });
    firstId = first.body.id;
    const second = await create({ notes: "", locationId: ctx.location2Id, businessDate: "2026-11-25" });
    expect(second.status).toBe(201);
    expect(second.body.notes).toBeNull();
    secondId = second.body.id;
    await pool.query(
      `INSERT INTO factory_ref_sacs (company_id, master_bale_id, weight_kg, selling_price, created_by)
       VALUES ($1, $2, '20.125', '10.00', $3), ($1, $2, '30.000', '12.00', $3)`,
      [ctx.companyId, firstId, ctx.userId]
    );
  });

  it("lists with remaining weight and applies every filter", async () => {
    const all = await agent.get("/api/factory/master-bales").query({ expectedCompanyId: ctx.companyId });
    expect(all.status).toBe(200);
    expect(all.body).toMatchObject({ page: 1, hasMore: false });
    expect(all.body.rows.map((row: { id: number }) => row.id)).toEqual([secondId, firstId]);
    const first = all.body.rows.find((row: { id: number }) => row.id === firstId);
    expect(first).toMatchObject({ allocatedWeightKg: "50.125", remainingWeightKg: "50.375", sackCount: 1 * 2 });
    const second = all.body.rows.find((row: { id: number }) => row.id === secondId);
    expect(second).toMatchObject({ allocatedWeightKg: "0.000", remainingWeightKg: "100.000", sackCount: 0 });

    const filtered = await agent.get("/api/factory/master-bales").query({
      expectedCompanyId: ctx.companyId,
      productId,
      locationId: ctx.locationId,
      from: "2026-11-01",
      to: "2026-11-21",
      search: "MB-",
      page: 1,
    });
    expect(filtered.status).toBe(200);
    expect(filtered.body.rows.map((row: { id: number }) => row.id)).toEqual([firstId]);

    // LIKE metacharacters are escaped, so "50%" matches the literal product name only.
    const literal = await agent
      .get("/api/factory/master-bales")
      .query({ expectedCompanyId: ctx.companyId, search: "50%" });
    expect(literal.body.rows).toHaveLength(2);
    const wildcard = await agent
      .get("/api/factory/master-bales")
      .query({ expectedCompanyId: ctx.companyId, search: "_ixed" });
    expect(wildcard.body.rows).toHaveLength(0);

    const pageTwo = await agent.get("/api/factory/master-bales").query({ expectedCompanyId: ctx.companyId, page: 2 });
    expect(pageTwo.body).toMatchObject({ page: 2, hasMore: false, rows: [] });
  });

  it("audits a metadata edit and skips the audit when nothing changed", async () => {
    const changed = await agent
      .patch(`/api/factory/master-bales/${firstId}`)
      .send({ expectedCompanyId: ctx.companyId, businessDate: "2026-11-21", notes: "" });
    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ id: firstId, businessDate: "2026-11-21", notes: null });
    expect(await auditCount(firstId)).toBe(1);

    const same = await agent
      .patch(`/api/factory/master-bales/${firstId}`)
      .send({ expectedCompanyId: ctx.companyId, businessDate: "2026-11-21" });
    expect(same.status).toBe(200);
    expect(await auditCount(firstId)).toBe(1);

    const notesOnly = await agent
      .patch(`/api/factory/master-bales/${firstId}`)
      .send({ expectedCompanyId: ctx.companyId, businessDate: "2026-11-21", notes: "Recounted" });
    expect(notesOnly.body.notes).toBe("Recounted");
    expect(await auditCount(firstId)).toBe(2);
  });

  it("hides another location's bale from an assigned-location editor (404, unchanged)", async () => {
    await setRole({ role: "Admin", assigned: ctx.locationId });
    const hidden = await agent
      .patch(`/api/factory/master-bales/${secondId}`)
      .send({ expectedCompanyId: ctx.companyId, businessDate: "2026-11-01", notes: "Moved" });
    expect(hidden.status).toBe(404);
    const scoped = await agent.get("/api/factory/master-bales").query({ expectedCompanyId: ctx.companyId });
    expect(scoped.body.rows.map((row: { id: number }) => row.id)).toEqual([firstId]);
    await setRole({ role: "Admin" });
    const row = await pool.query("SELECT business_date::text, notes FROM factory_master_bales WHERE id = $1", [
      secondId,
    ]);
    expect(row.rows[0]).toEqual({ business_date: "2026-11-25", notes: null });
  });
});
