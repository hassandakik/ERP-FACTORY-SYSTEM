import express from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ reserve: vi.fn(), list: vi.fn(), scope: vi.fn() }));
vi.mock("../server/db", () => ({ pool: {} }));
vi.mock("../server/services/retail/onlineOrders", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../server/services/retail/onlineOrders")>();
  return { ...actual, reserveOnlineOrder: h.reserve };
});
vi.mock("../server/services/retail/sharedRetailCatalog", () => ({
  readSharedRetailCatalog: h.list,
  readSharedRetailCatalogPhoto: vi.fn(),
}));
vi.mock("../server/services/security/databaseScopeRuntimeContext", () => ({
  createTenantDatabaseScope: (company: number) => company,
  runWithDatabaseScopeRuntimeContext: (company: number, work: () => unknown) => {
    h.scope(company);
    return work();
  },
}));

import { registerSharedRetailCatalog } from "../server/routes/sharedRetailCatalog";
import { createCatalogLink } from "../server/services/retail/catalogLink";

function app() {
  const instance = express();
  instance.use(express.json());
  registerSharedRetailCatalog(instance);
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
  h.reserve.mockResolvedValue(receipt);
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
    const response = await request(instance).post("/shared-stock/data").set("X-Catalog-Key", key()).send(body);
    expect(response.status).toBe(200);
    expect(response.body).toEqual(receipt);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(h.reserve).toHaveBeenCalledWith({}, 31, body);
    expect(h.scope).toHaveBeenCalledWith(31);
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

  it("keeps production checkout disabled", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const instance = app();
    const data = await request(instance).get("/shared-stock/data").set("X-Catalog-Key", key());
    expect(data.headers["x-catalog-ordering"]).toBe("disabled");
    const result = await request(instance).post("/shared-stock/data").set("X-Catalog-Key", key()).send(order());
    expect(result.status).toBe(404);
    expect(h.reserve).not.toHaveBeenCalled();
  });

  it("returns a recoverable conflict for unavailable stock and hides internal errors", async () => {
    const instance = app();
    h.reserve.mockRejectedValueOnce(new Error("Insufficient available stock"));
    const post = () => request(instance).post("/shared-stock/data").set("X-Catalog-Key", key()).send(order());
    expect((await post()).status).toBe(409);
    h.reserve.mockRejectedValueOnce(new Error("private database details"));
    const result = await post();
    expect(result.status).toBe(503);
    expect(result.body).toEqual({ code: "ORDER_UNAVAILABLE" });
  });
});
