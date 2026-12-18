import { getDatabaseScopeRuntimeContext } from "../server/services/security/databaseScopeRuntimeContext";
import express from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ reserve: vi.fn(), challenge: vi.fn(), list: vi.fn(), scope: vi.fn() }));

beforeEach(async () => {
  const onlineOrderActions = await import("../server/services/retail/onlineOrderActions");
  vi.spyOn(onlineOrderActions, "reserveVerifiedOnlineOrder").mockImplementation(
    vi.fn().mockImplementation((...args: Parameters<typeof onlineOrderActions.reserveVerifiedOnlineOrder>) => {
      h.scope(getDatabaseScopeRuntimeContext());
      return h.reserve(...args);
    })
  );
  vi.spyOn(onlineOrderActions, "requestOrderPhoneCode").mockImplementation(h.challenge);
  const sharedRetailCatalog = await import("../server/services/retail/sharedRetailCatalog");
  vi.spyOn(sharedRetailCatalog, "readSharedRetailCatalog").mockImplementation(h.list);
  vi.spyOn(sharedRetailCatalog, "readSharedRetailCatalogPhoto").mockImplementation(vi.fn());
});

import { registerSharedRetailCatalog } from "../server/routes/sharedRetailCatalog";
import { createCatalogLink } from "../server/services/retail/catalogLink";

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
const receipt = { id: "test-reference", expires_at: "2026-12-17T13:00:00Z", status: "pending" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SESSION_SECRET", secret);
  vi.stubEnv("RETAIL_ONLINE_ORDERING_ENABLED", "true");
  vi.stubEnv("RETAIL_ONLINE_ORDER_COMPANIES", "31");
  vi.stubEnv("RETAIL_ONLINE_OTP_ENABLED", "true");
  vi.stubEnv("RETAIL_ONLINE_OTP_SECRET", "test-".repeat(8));
  vi.stubEnv("RETAIL_ONLINE_OTP_INSTANCE_ID", "1234567890");
  h.reserve.mockResolvedValue(receipt);
  h.challenge.mockResolvedValue(true);
  h.list.mockResolvedValue([]);
});
afterEach(() => vi.unstubAllEnvs());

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
    expect(response.body).toEqual(receipt);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(h.reserve).toHaveBeenCalledWith(31, body, "123456", "test-".repeat(8));
    expect(h.scope).toHaveBeenCalledWith(expect.objectContaining({ kind: "tenant", companyId: 31 }));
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
    expect(h.challenge).toHaveBeenCalledWith(31, input, "test-".repeat(8), expect.any(Function));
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

afterEach(() => {
  vi.restoreAllMocks();
});
