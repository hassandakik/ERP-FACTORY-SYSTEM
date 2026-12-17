import express from "express";
import session from "express-session";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { markOfflinePageRead } from "../server/security/access/offlinePageReadPolicy";
import type { EffectiveRouteAccess } from "../server/security/access/routeAccessManifest";
import type { ActiveCompanyPermissionContext } from "../server/services/security/activeCompanyPermissionContext";

const originalFlag = process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED;
afterEach(() => {
  if (originalFlag === undefined) delete process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED;
  else process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED = originalFlag;
});

/** The resolved access of an ordinary active-company read with no cross-company scope. */
const activeCompanyRead: EffectiveRouteAccess = {
  ruleIds: [],
  companyScope: "active-company",
  crossCompany: new Set(),
  companyRoles: [],
  permissions: [],
  policies: [],
  pathCompanyIds: [],
  methodFallback: false,
};

function permissionContext(role: string, companyId: number, userId: string): ActiveCompanyPermissionContext {
  return {
    userId,
    companyId,
    role,
    developerBypass: false,
    assignedLocationId: null,
    cashAccountId: null,
    posStation: null,
    canSellNegativeStock: false,
    posViewOnly: false,
    daybookEditDays: 0,
    canAccessCustomers: true,
    canDeleteRecords: false,
  };
}

/** One real offline page read of /api/pos/customers; returns the response headers (lower-cased names). */
async function run(
  role: string,
  options: { companyId?: number; sessionCompanyId?: number; userId?: string; sessionUserId?: string } = {}
) {
  process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED = "1";
  const app = express();
  app.use(session({ secret: "offline-page-read-policy-test", resave: false, saveUninitialized: false }));
  app.get("/api/pos/customers", (req, res) => {
    req.session.currentCompanyId = options.sessionCompanyId ?? 7;
    req.session.userId = options.sessionUserId ?? options.userId ?? "reader";
    markOfflinePageRead(
      req,
      res,
      activeCompanyRead,
      permissionContext(role, options.companyId ?? 7, options.userId ?? "reader")
    );
    res.json([]);
  });
  const response = await request(app).get("/api/pos/customers").set("X-ERP-Offline-Read", "1");
  expect(response.status).toBe(200);
  return new Map(Object.entries(response.headers));
}

describe("offline POS customer balance scope", () => {
  it("refuses a saved-response header to location-bound POS terminal actors", async () => {
    expect((await run("POS")).has("x-erp-offline-read-scope")).toBe(false);
  });

  it("marks the already-authorized response only for its exact non-terminal actor and company", async () => {
    expect((await run("Admin")).get("x-erp-offline-read-scope")).toBe("7:reader");
    expect((await run("Admin", { companyId: 8 })).has("x-erp-offline-read-scope")).toBe(false);
    expect((await run("Admin", { userId: "other", sessionUserId: "reader" })).has("x-erp-offline-read-scope")).toBe(
      false
    );
  });
});
