import express from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

import { pool } from "../server/db";
import { registerSharedRetailCatalog } from "../server/routes/sharedRetailCatalog";
import { createCatalogLink } from "../server/services/retail/catalogLink";
import * as phoneVerification from "../server/services/retail/onlineOrderPhoneVerification";
import * as sharedRetailCatalog from "../server/services/retail/sharedRetailCatalog";
import { getDatabaseScopeRuntimeContext } from "../server/services/security/databaseScopeRuntimeContext";

/** The tenant company whose database scope was active when the reservation ran. */
let reservedUnderCompany: number | undefined;
let h: {
  reserve: ReturnType<typeof spyOnReserve>;
  challenge: ReturnType<typeof spyOnChallenge>;
};

function spyOnReserve() {
  return vi.spyOn(phoneVerification, "reserveVerifiedOnlineOrder").mockImplementation(async () => {
    const scope = getDatabaseScopeRuntimeContext();
    reservedUnderCompany = scope?.kind === "tenant" ? scope.companyId : undefined;
    return receipt;
  });
}
function spyOnChallenge() {
  return vi.spyOn(phoneVerification, "requestOrderPhoneCode").mockResolvedValue(true);
}

function app() {
  const instance = express();
  instance.use(express.json());
  registerSharedRetailCatalog(instance, vi.fn().mockResolvedValue(true));
  return instance;
}

const secret = "catalog-checkout-test";
const order = () => ({
  requestId: randomUUID(),
  name: "Test Customer",
  phone: "+96170123456",
  area: "Beirut",
  fulfillment: "pickup",
  items: [{ variantId: 1, quantity: 2 }],
});
const key = () => createCatalogLink(31, secret);
const receipt = { id: "test-reference", expires_at: new Date("2026-12-17T13:00:00Z"), status: "pending" };

beforeEach(() => {
  reservedUnderCompany = undefined;
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", secret);
  vi.stubEnv("RETAIL_ONLINE_ORDERING_ENABLED", "true");
  vi.stubEnv("RETAIL_ONLINE_ORDER_COMPANIES", "31");
  vi.stubEnv("RETAIL_ONLINE_OTP_ENABLED", "true");
  vi.stubEnv("RETAIL_ONLINE_OTP_SECRET", "test-".repeat(8));
  vi.stubEnv("RETAIL_ONLINE_OTP_INSTANCE_ID", "1234567890");
  h = { reserve: spyOnReserve(), challenge: spyOnChallenge() };
  vi.spyOn(sharedRetailCatalog, "readSharedRetailCatalog").mockResolvedValue([]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("signed guest catalog ordering", () => {
  it("advertises capability and sends only the reservation receipt", async () => {
    const instance = app();
    const data = await request(instance).get("/shared-stock/data").set("X-Catalog-Key", key());
    expect(data.status).toBe(200);
    expect(data.headers["x-catalog-ordering"]).toBe("enabled");
    const body = order();
    const response = await request(instance)
      .post("/shared-stock/data")
      .set("X-Catalog-Key", key())
      .send({ ...body, otp: "123456" });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...receipt, expires_at: receipt.expires_at.toISOString() });
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(h.reserve).toHaveBeenCalledWith(pool, 31, body, "123456", "test-".repeat(8));
    expect(reservedUnderCompany).toBe(31);
  });

  it("rejects missing or foreign keys and tenant spoofing before reserving", async () => {
    const instance = app();
    expect((await request(instance).post("/shared-stock/data").send(order())).status).toBe(403);
    const foreign = createCatalogLink(32, secret);
    expect(
      (await request(instance).post("/shared-stock/data").set("X-Catalog-Key", foreign).send(order())).status
    ).toBe(404);
    const spoofed = { ...order(), companyId: 32 };
    expect((await request(instance).post("/shared-stock/data").set("X-Catalog-Key", key()).send(spoofed)).status).toBe(
      400
    );
    expect(h.reserve).not.toHaveBeenCalled();
  });

  it("requires a code and accepts only the signed tenant challenge action", async () => {
    const instance = app();
    const post = (body: unknown) =>
      request(instance)
        .post("/shared-stock/data")
        .set("X-Catalog-Key", key())
        .send(body as object);
    expect((await post(order())).status).toBe(401);
    expect(h.reserve).not.toHaveBeenCalled();
    const input = { action: "request-code", requestId: randomUUID(), phone: "+96170123456" };
    expect((await post(input)).status).toBe(202);
    expect(h.challenge).toHaveBeenCalledWith(pool, 31, input, "test-".repeat(8), expect.any(Function));
    expect((await post({ ...input, companyId: 32 })).status).toBe(400);
    h.reserve.mockRejectedValueOnce(new Error("Phone verification required"));
    expect((await post({ ...order(), otp: "123456" })).status).toBe(401);
  });

  it("keeps production checkout disabled", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const instance = app();
    const data = await request(instance).get("/shared-stock/data").set("X-Catalog-Key", key());
    expect(data.headers["x-catalog-ordering"]).toBe("disabled");
    const result = await request(instance)
      .post("/shared-stock/data")
      .set("X-Catalog-Key", key())
      .send({ ...order(), otp: "123456" });
    expect(result.status).toBe(404);
    expect(h.reserve).not.toHaveBeenCalled();
  });

  it("returns a recoverable conflict for unavailable stock and hides internal errors", async () => {
    const instance = app();
    h.reserve.mockRejectedValueOnce(new Error("Insufficient available stock"));
    const post = () =>
      request(instance)
        .post("/shared-stock/data")
        .set("X-Catalog-Key", key())
        .send({ ...order(), otp: "123456" });
    expect((await post()).status).toBe(409);
    h.reserve.mockRejectedValueOnce(new Error("private database details"));
    const result = await post();
    expect(result.status).toBe(503);
    expect(result.body).toEqual({ code: "ORDER_UNAVAILABLE" });
  });
});
