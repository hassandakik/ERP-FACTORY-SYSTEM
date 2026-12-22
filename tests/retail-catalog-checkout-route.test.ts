/**
 * Signed guest catalog ordering (server/routes/sharedRetailCatalog.ts) over HTTP
 * against PostgreSQL: a retail company with one stocked variant, the real
 * phone-code challenge and reservation services, and a captured code sender in
 * place of the WhatsApp provider.
 */
import express from "express";
import request from "supertest";
import { randomInt, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { defined } from "@shared/defined";
import { pool } from "../server/db";
import { registerSharedRetailCatalog } from "../server/routes/sharedRetailCatalog";
import { createCatalogLink } from "../server/services/retail/catalogLink";
import { getDatabaseScopeRuntimeContext } from "../server/services/security/databaseScopeRuntimeContext";

const secret = "catalog-checkout-test";
const otpSecret = "test-".repeat(8);
const instanceId = "1234567890";
let companyId: number;
let locationId: number;
let variantId: number;
let brokenVariantId: number;

/** Codes and tenant scopes seen by the provider boundary, newest last. */
const delivered: { phone: string; code: string; instance: string; scope: unknown }[] = [];
const sendCode = vi.fn(async (phone: string, code: string, instance: string) => {
  const scope = getDatabaseScopeRuntimeContext();
  delivered.push({ phone, code, instance, scope: scope?.kind === "tenant" ? scope.companyId : null });
  return true;
});

beforeAll(async () => {
  const code = `CATCK${Date.now().toString(36).toUpperCase()}`;
  const company = await pool.query<{ id: number }>(
    "INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'retail') RETURNING id",
    [code]
  );
  companyId = company.rows[0].id;
  const location = await pool.query<{ id: number }>(
    "INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Shop') RETURNING id",
    [companyId, `${code}-L`]
  );
  locationId = location.rows[0].id;
  const product = await pool.query<{ id: number }>(
    "INSERT INTO retail_products (company_id, code, name) VALUES ($1, $2, 'Jacket') RETURNING id",
    [companyId, `${code}-P`]
  );
  // The broken variant has a price the allocation table refuses, which makes the
  // reservation fail inside the database with an internal error.
  const variants = await pool.query<{ id: number }>(
    `INSERT INTO retail_product_variants (company_id, product_id, barcode, size, selling_price)
     VALUES ($1, $2, $3, 'M', 25), ($1, $2, $4, 'L', -1) RETURNING id`,
    [companyId, product.rows[0].id, `${code}-M`, `${code}-B`]
  );
  [variantId, brokenVariantId] = variants.rows.map((row) => row.id);
  await pool.query(
    `INSERT INTO retail_variant_inventory (company_id, location_id, variant_id, quantity)
     VALUES ($1, $2, $3, 5), ($1, $2, $4, 5)`,
    [companyId, locationId, variantId, brokenVariantId]
  );
});

afterAll(async () => {
  if (!companyId) return;
  for (const table of [
    "retail_online_whatsapp_outbox",
    "retail_online_allocations",
    "retail_online_orders",
    "retail_online_phone_challenges",
    "retail_variant_inventory",
    "retail_product_variants",
    "retail_products",
    "locations",
  ]) {
    await pool.query(`DELETE FROM ${table} WHERE company_id = $1`, [companyId]);
  }
  await pool.query("DELETE FROM companies WHERE id = $1", [companyId]);
});

function app() {
  const instance = express();
  instance.use(express.json());
  registerSharedRetailCatalog(instance, sendCode);
  return instance;
}

/** A phone of its own per order: one pending order and one code a minute per phone. */
const phone = () => `+9617${String(randomInt(1_000_000, 9_999_999))}`;
const order = (overrides: { phone?: string; quantity?: number; variant?: number } = {}) => ({
  requestId: randomUUID(),
  name: "Test Customer",
  phone: overrides.phone ?? phone(),
  area: "Beirut",
  fulfillment: "pickup",
  items: [{ variantId: overrides.variant ?? variantId, quantity: overrides.quantity ?? 2 }],
});
const key = () => createCatalogLink(companyId, secret);
const post = (instance: express.Express, body: object, catalogKey: string | null = key()) => {
  const call = request(instance).post("/shared-stock/data");
  return (catalogKey === null ? call : call.set("X-Catalog-Key", catalogKey)).send(body);
};

/** Requests a code for the order's phone and returns the delivered code. */
async function verifiedCode(instance: express.Express, body: { requestId: string; phone: string }) {
  const response = await post(instance, { action: "request-code", requestId: body.requestId, phone: body.phone });
  expect(response.status).toBe(202);
  return defined(delivered.at(-1), "a delivered code").code;
}

async function storedOrders(requestId?: string) {
  const rows = await pool.query<{ id: string; status: string; expires_at: Date }>(
    `SELECT id, status, expires_at FROM retail_online_orders
     WHERE company_id = $1 AND ($2::uuid IS NULL OR request_id = $2::uuid)`,
    [companyId, requestId ?? null]
  );
  return rows.rows;
}

async function reservedPieces(orderId: string) {
  const rows = await pool.query<{ variant_id: number; location_id: number; quantity: string }>(
    "SELECT variant_id, location_id, quantity FROM retail_online_allocations WHERE company_id = $1 AND order_id = $2",
    [companyId, orderId]
  );
  return rows.rows.map((row) => ({ ...row, quantity: Number(row.quantity) }));
}

beforeEach(() => {
  sendCode.mockClear();
  delivered.length = 0;
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", secret);
  vi.stubEnv("RETAIL_ONLINE_ORDERING_ENABLED", "true");
  vi.stubEnv("RETAIL_ONLINE_ORDER_COMPANIES", String(companyId));
  vi.stubEnv("RETAIL_ONLINE_OTP_ENABLED", "true");
  vi.stubEnv("RETAIL_ONLINE_OTP_SECRET", otpSecret);
  vi.stubEnv("RETAIL_ONLINE_OTP_INSTANCE_ID", instanceId);
});
afterEach(() => vi.unstubAllEnvs());

describe("signed guest catalog ordering", () => {
  it("advertises capability and sends only the reservation receipt", async () => {
    const instance = app();
    const data = await request(instance).get("/shared-stock/data").set("X-Catalog-Key", key());
    expect(data.status).toBe(200);
    expect(data.headers["x-catalog-ordering"]).toBe("enabled");
    expect(data.body).toContainEqual(expect.objectContaining({ variant: variantId, availableQuantity: 5 }));
    const body = order();
    const code = await verifiedCode(instance, body);
    expect(delivered.at(-1)).toEqual({ phone: body.phone, code, instance: instanceId, scope: companyId });
    const response = await post(instance, { ...body, otp: code });
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    const [stored] = await storedOrders(body.requestId);
    expect(response.body).toEqual({ id: stored.id, expires_at: stored.expires_at.toISOString(), status: "pending" });
    expect(await reservedPieces(stored.id)).toEqual([{ variant_id: variantId, location_id: locationId, quantity: 2 }]);
  });

  it("rejects missing or foreign keys and tenant spoofing before reserving", async () => {
    const instance = app();
    const before = (await storedOrders()).length;
    expect((await post(instance, order(), null)).status).toBe(403);
    const foreign = createCatalogLink(companyId + 100000, secret);
    expect((await post(instance, order(), foreign)).status).toBe(404);
    const spoofed = { ...order(), companyId: companyId + 100000 };
    expect((await post(instance, spoofed)).status).toBe(400);
    expect((await storedOrders()).length).toBe(before);
  });

  it("requires a code and accepts only the signed tenant challenge action", async () => {
    const instance = app();
    const body = order();
    expect((await post(instance, body)).status).toBe(401);
    expect(await storedOrders(body.requestId)).toEqual([]);
    const input = { action: "request-code", requestId: body.requestId, phone: body.phone };
    expect((await post(instance, input)).status).toBe(202);
    expect(sendCode).toHaveBeenCalledWith(body.phone, expect.stringMatching(/^\d{6}$/), instanceId);
    expect(delivered.at(-1)?.scope).toBe(companyId);
    const challenge = await pool.query(
      "SELECT 1 FROM retail_online_phone_challenges WHERE company_id = $1 AND request_id = $2",
      [companyId, body.requestId]
    );
    expect(challenge.rowCount).toBe(1);
    expect((await post(instance, { ...input, requestId: randomUUID(), companyId: companyId + 1 })).status).toBe(400);
    expect(sendCode).toHaveBeenCalledTimes(1);
    const code = defined(delivered.at(-1), "a delivered code").code;
    const wrong = code === "000000" ? "111111" : "000000";
    const refused = await post(instance, { ...body, otp: wrong });
    expect(refused.status).toBe(401);
    expect(refused.body).toEqual({ code: "PHONE_VERIFICATION_REQUIRED" });
    expect(await storedOrders(body.requestId)).toEqual([]);
  });

  it("keeps production checkout disabled", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const instance = app();
    const data = await request(instance).get("/shared-stock/data").set("X-Catalog-Key", key());
    expect(data.headers["x-catalog-ordering"]).toBe("disabled");
    const body = order();
    const result = await post(instance, { ...body, otp: "123456" });
    expect(result.status).toBe(404);
    expect(
      await post(instance, { action: "request-code", requestId: body.requestId, phone: body.phone })
    ).toMatchObject({
      status: 404,
    });
    expect(sendCode).not.toHaveBeenCalled();
    expect(await storedOrders(body.requestId)).toEqual([]);
  });

  it("returns a recoverable conflict for unavailable stock and hides internal errors", async () => {
    const instance = app();
    const tooMany = order({ quantity: 50 });
    const conflict = await post(instance, { ...tooMany, otp: await verifiedCode(instance, tooMany) });
    expect(conflict.status).toBe(409);
    expect(conflict.body).toEqual({ code: "ORDER_CONFLICT", message: "Insufficient available stock" });
    expect(await storedOrders(tooMany.requestId)).toEqual([]);
    const broken = order({ variant: brokenVariantId });
    const result = await post(instance, { ...broken, otp: await verifiedCode(instance, broken) });
    expect(result.status).toBe(503);
    expect(result.body).toEqual({ code: "ORDER_UNAVAILABLE" });
    expect(await storedOrders(broken.requestId)).toEqual([]);
  });
});
