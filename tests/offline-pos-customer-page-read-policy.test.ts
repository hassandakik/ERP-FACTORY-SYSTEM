import type { Request, Response } from "express";
import { afterEach, describe, expect, it } from "vitest";
import { markOfflinePageRead } from "../server/security/access/offlinePageReadPolicy";
import type { EffectiveRouteAccess } from "../server/security/access/routeAccessManifestHelpers";
import type { ActiveCompanyPermissionContext } from "../server/services/security/activeCompanyPermissionContext";
import type { RequestDouble, ResponseDouble } from "./helpers/fakeRouteApp";

const activeCompanyAccess: EffectiveRouteAccess = {
  ruleIds: [],
  companyScope: "active-company",
  crossCompany: new Set(),
  companyRoles: [],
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

function run(
  role: string,
  options: { companyId?: number; sessionCompanyId?: number; userId?: string; sessionUserId?: string } = {}
) {
  process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED = "1";
  const headers = new Map<string, string>();
  const offlineReadHeader = (name: string) => (name === "X-ERP-Offline-Read" ? "1" : undefined);
  const req: RequestDouble = {
    method: "GET",
    path: "/api/pos/customers",
    query: {},
    session: {
      currentCompanyId: options.sessionCompanyId ?? 7,
      userId: options.sessionUserId ?? options.userId ?? "reader",
    },
    // Express overloads get(); the policy reads only request headers.
    get: offlineReadHeader as Request["get"],
  };
  const res: ResponseDouble = {};
  res.setHeader = (name, value) => {
    headers.set(name, String(value));
    return res as Response;
  };
  const vary: Pick<Response, "vary"> = { vary: () => res as Response };
  const context: ActiveCompanyPermissionContext = {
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
    canAccessCustomers: true,
    canDeleteRecords: false,
  };
  markOfflinePageRead(req as Request, { ...res, ...vary } as Response, activeCompanyAccess, context);
  return headers;
}

describe("offline POS customer balance scope", () => {
  it("refuses a saved-response header to location-bound POS terminal actors", () => {
    expect(run("POS").has("X-ERP-Offline-Read-Scope")).toBe(false);
  });

  it("marks the already-authorized response only for its exact non-terminal actor and company", () => {
    expect(run("Admin").get("X-ERP-Offline-Read-Scope")).toBe("7:reader");
    expect(run("Admin", { companyId: 8 }).has("X-ERP-Offline-Read-Scope")).toBe(false);
    expect(run("Admin", { userId: "other", sessionUserId: "reader" }).has("X-ERP-Offline-Read-Scope")).toBe(false);
  });
});
