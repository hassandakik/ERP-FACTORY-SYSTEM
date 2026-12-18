import express, { type Request, type RequestHandler } from "express";
import session from "express-session";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REQUIRED_ROLES_METADATA, requireAuth } from "../server/auth";
import { pool } from "../server/db";
import { registerRetailOnlineOrderStaffRoutes } from "../server/routes/retailOnlineOrderStaffRoutes";
import * as retailCompanyGuard from "../server/routes/retailCompanyGuard";
import * as permissionContext from "../server/services/security/activeCompanyPermissionContext";
import * as staffInbox from "../server/services/retail/onlineOrderStaffInbox";
import * as onlineOrders from "../server/services/retail/onlineOrders";
import { captureRoutes, type RegisteredHandler } from "./helpers/fakeRouteApp";

const context: permissionContext.ActiveCompanyPermissionContext = {
  companyId: 31,
  userId: "authorized-staff",
  role: "Owner",
  developerBypass: false,
  assignedLocationId: null,
  cashAccountId: null,
  posStation: null,
  canSellNegativeStock: true,
  posViewOnly: false,
  daybookEditDays: 0,
  canAccessCustomers: true,
  canDeleteRecords: false,
};
const endpoint = "/api/retail/online-orders";
const id = randomUUID();
const routes = captureRoutes(registerRetailOnlineOrderStaffRoutes);
const listChain = routes.get(`GET ${endpoint}`) ?? [];
const decisionChain = routes.get(`POST ${endpoint}/:id/decision`) ?? [];

/**
 * The registered chains, behind a real session. A request with X-Test-Role
 * stands for a signed-in member of company 31 with that session role (what
 * requireAuth would establish); a request without it meets the real
 * requireAuth, which every chain starts with (asserted below).
 */
function signedInAs(): RequestHandler {
  return (req, _res, next) => {
    const role = req.get("X-Test-Role");
    if (!role) return next();
    req.session.userId = context.userId;
    req.session.currentCompanyId = 31;
    req.session.currentRole = role;
    const user: Partial<NonNullable<Request["user"]>> = { id: context.userId, role };
    req.user = user as NonNullable<Request["user"]>;
    next();
  };
}
function chainAfterAuth(chain: RegisteredHandler[]): RequestHandler[] {
  const [authenticate, ...rest] = chain;
  const gate: RequestHandler = (req, res, next) => (req.user ? next() : authenticate(req, res, next));
  return [gate, ...rest];
}
function app() {
  const a = express();
  a.use(express.json());
  a.use(session({ secret: "retail-staff-route-test", resave: false, saveUninitialized: false }));
  a.use(signedInAs());
  a.get(endpoint, ...chainAfterAuth(listChain));
  a.post(`${endpoint}/:id/decision`, ...chainAfterAuth(decisionChain));
  return a;
}

let h: {
  context: ReturnType<typeof spyOnContext>;
  inbox: ReturnType<typeof spyOnInbox>;
  decision: ReturnType<typeof spyOnDecision>;
};
const spyOnContext = () => vi.spyOn(permissionContext, "getActiveCompanyPermissionContext").mockResolvedValue(context);
const spyOnInbox = () => vi.spyOn(staffInbox, "readOnlineOrderInbox").mockResolvedValue({ orders: [], hasMore: false });
const spyOnDecision = () =>
  vi
    .spyOn(onlineOrders, "decideOnlineOrder")
    .mockResolvedValue({ id, status: "approved", expires_at: new Date("2026-12-18T00:00:00Z") });

beforeEach(() => {
  vi.spyOn(retailCompanyGuard, "requireRetailCompany").mockResolvedValue(31);
  h = { context: spyOnContext(), inbox: spyOnInbox(), decision: spyOnDecision() };
});
afterEach(() => vi.restoreAllMocks());

describe("retail online order staff access", () => {
  it("guards both chains with the real session check and the Owner/Admin role list", () => {
    for (const chain of [listChain, decisionChain]) {
      expect(chain[0]).toBe(requireAuth);
      const roles = chain[1];
      expect(roles && REQUIRED_ROLES_METADATA in roles ? roles[REQUIRED_ROLES_METADATA] : undefined).toEqual([
        "Owner",
        "Admin",
      ]);
    }
  });
  it("requires session Owner/Admin and rechecks canonical active-company access", async () => {
    const a = app();
    expect((await request(a).get(endpoint)).status).toBe(401);
    for (const role of ["POS", "View Only", "Create Only", "Manager", "ERP Tester"])
      expect((await request(a).get(endpoint).set("X-Test-Role", role)).status).toBe(403);
    for (const override of [
      { role: "View Only" },
      { assignedLocationId: 1 },
      { posViewOnly: true },
      { companyId: 32 },
    ]) {
      h.context.mockResolvedValueOnce({ ...context, ...override });
      expect((await request(a).get(endpoint).set("X-Test-Role", "Owner")).status).toBe(403);
    }
    expect(h.inbox).not.toHaveBeenCalled();
  });
  it("uses only active company and bounded strict query, returns no-store", async () => {
    const a = app();
    const query = (suffix: string) =>
      request(a)
        .get(endpoint + suffix)
        .set("X-Test-Role", "Owner");
    expect((await query("?companyId=32")).status).toBe(400);
    expect((await query("?page=0")).status).toBe(400);
    const result = await query("?status=expired&page=2&search=test");
    expect(result.status).toBe(200);
    expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(h.inbox).toHaveBeenCalledWith(pool, 31, { status: "expired", page: 2, search: "test" });
  });
  it("requires reason to release, rejects forged actor and tenant, maps conflict", async () => {
    const a = app();
    const post = (body: object) =>
      request(a)
        .post(endpoint + "/" + id + "/decision")
        .set("X-Test-Role", "Owner")
        .send(body);
    expect((await post({ decision: "cancelled" })).status).toBe(400);
    expect((await post({ decision: "approved", companyId: 32, actor: "forged" })).status).toBe(400);
    expect(h.decision).not.toHaveBeenCalled();
    expect((await post({ decision: "rejected", reason: "Not available" })).status).toBe(200);
    expect(h.decision).toHaveBeenCalledWith(pool, 31, id, "authorized-staff", "rejected", "Not available");
    h.decision.mockRejectedValueOnce(new Error("Order unavailable or expired"));
    expect((await post({ decision: "approved" })).status).toBe(409);
  });
});
