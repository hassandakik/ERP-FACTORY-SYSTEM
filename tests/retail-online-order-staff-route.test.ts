import express from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";

const h = vi.hoisted(() => ({ context: vi.fn(), retail: vi.fn(), inbox: vi.fn(), decision: vi.fn() }));
vi.mock("../server/auth", () => ({
  requireAuth: (req: Request, res: Response, next: NextFunction) =>
    req.get("X-Test-Role") ? next() : res.sendStatus(401),
  requireRole:
    (...roles: string[]) =>
    (req: Request, res: Response, next: NextFunction) =>
      roles.includes(req.get("X-Test-Role") ?? "") ? next() : res.sendStatus(403),
}));
vi.mock("../server/db", () => ({ pool: {} }));
vi.mock("../server/routes/retailCompanyGuard", () => ({ requireRetailCompany: h.retail }));
vi.mock("../server/services/security/activeCompanyPermissionContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../server/services/security/activeCompanyPermissionContext")>();
  return { ...actual, getActiveCompanyPermissionContext: h.context };
});
vi.mock("../server/services/retail/onlineOrderStaffInbox", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../server/services/retail/onlineOrderStaffInbox")>();
  return { ...actual, readOnlineOrderInbox: h.inbox };
});
vi.mock("../server/services/retail/onlineOrders", () => ({ decideOnlineOrder: h.decision }));
import { registerRetailOnlineOrderStaffRoutes } from "../server/routes/retailOnlineOrderStaffRoutes";

const context = {
  companyId: 31,
  userId: "authorized-staff",
  role: "Owner",
  assignedLocationId: null,
  posViewOnly: false,
};
const endpoint = "/api/retail/online-orders";
const id = randomUUID();
function app() {
  const a = express();
  a.use(express.json());
  registerRetailOnlineOrderStaffRoutes(a);
  return a;
}
beforeEach(() => {
  vi.resetAllMocks();
  h.retail.mockResolvedValue(31);
  h.context.mockResolvedValue(context);
  h.inbox.mockResolvedValue({ orders: [], hasMore: false });
  h.decision.mockResolvedValue({ id, status: "approved" });
});

describe("retail online order staff access", () => {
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
    expect(h.inbox).toHaveBeenCalledWith({}, 31, { status: "expired", page: 2, search: "test" });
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
    expect(h.decision).toHaveBeenCalledWith({}, 31, id, "authorized-staff", "rejected", "Not available");
    h.decision.mockRejectedValueOnce(new Error("Order unavailable or expired"));
    expect((await post({ decision: "approved" })).status).toBe(409);
  });
});
