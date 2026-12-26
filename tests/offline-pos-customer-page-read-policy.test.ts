import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { markOfflinePageRead } from "../server/security/access/offlinePageReadPolicy";
import type { EffectiveRouteAccess } from "../server/security/access/routeAccessManifestHelpers";

const activeCompanyAccess: EffectiveRouteAccess = {
  ruleIds: [],
  companyScope: "active-company",
  crossCompany: new Set(),
  companyRoles: [],
  sessionRoleAllow: null,
  permissions: [],
  policies: [],
  pathCompanyIds: [],
  methodFallback: false,
};

const originalFlag = process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED;
afterEach(() => {
  if (originalFlag === undefined) delete process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED;
  else process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED = originalFlag;
});

async function run(
  role: string,
  options: { companyId?: number; sessionCompanyId?: number; userId?: string; sessionUserId?: string } = {}
) {
  process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED = "1";
  const app = express();
  app.get("/api/pos/customers", (req, res) => {
    Object.assign(req, {
      session: {
        currentCompanyId: options.sessionCompanyId ?? 7,
        userId: options.sessionUserId ?? options.userId ?? "reader",
      },
    });
    markOfflinePageRead(req, res, activeCompanyAccess, {
      companyId: options.companyId ?? 7,
      userId: options.userId ?? "reader",
      role,
      developerBypass: false,
      assignedLocationId: null,
      cashAccountId: null,
      posStation: null,
      canSellNegativeStock: false,
      posViewOnly: false,
      daybookEditDays: 0,
      canAccessCustomers: false,
      canDeleteRecords: false,
    });
    res.sendStatus(200);
  });
  const response = await request(app).get("/api/pos/customers").set("X-ERP-Offline-Read", "1").expect(200);
  return response.headers["x-erp-offline-read-scope"];
}

describe("offline POS customer balance scope", () => {
  it("refuses a saved-response header to location-bound POS terminal actors", async () => {
    expect(await run("POS")).toBeUndefined();
  });

  it("marks the already-authorized response only for its exact non-terminal actor and company", async () => {
    expect(await run("Admin")).toBe("7:reader");
    expect(await run("Admin", { companyId: 8 })).toBeUndefined();
    expect(await run("Admin", { userId: "other", sessionUserId: "reader" })).toBeUndefined();
  });
});

describe("offline eligibility for strict custom data reads", () => {
  it("suppresses both page and core scope headers without changing the ordinary marking path", async () => {
    process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED = "1";
    const app = express();
    app.get("/api/stock-items/light", (req, res) => {
      Object.assign(req, {
        session: { currentCompanyId: 7, userId: "reader" },
        customStrictRead: req.get("X-Test-Strict") === "1" ? true : undefined,
      });
      markOfflinePageRead(req, res, activeCompanyAccess, {
        companyId: 7,
        userId: "reader",
        role: "Normal User",
        developerBypass: false,
        assignedLocationId: null,
        cashAccountId: null,
        posStation: null,
        canSellNegativeStock: false,
        posViewOnly: false,
        daybookEditDays: 0,
        canAccessCustomers: false,
        canDeleteRecords: false,
      });
      res.sendStatus(200);
    });
    const read = (strict: boolean) =>
      request(app)
        .get("/api/stock-items/light")
        .set("X-Test-Strict", strict ? "1" : "0")
        .set("X-ERP-Offline-Read", "1")
        .set("X-ERP-Offline-Core-Read", "1")
        .expect(200);
    const ordinary = await read(false);
    expect(ordinary.headers["x-erp-offline-read-scope"]).toBe("7:reader");
    expect(ordinary.headers["x-erp-offline-core-scope"]).toBe("7:reader");
    const strict = await read(true);
    expect(strict.headers["x-erp-offline-read-scope"]).toBeUndefined();
    expect(strict.headers["x-erp-offline-core-scope"]).toBeUndefined();
  });
});
