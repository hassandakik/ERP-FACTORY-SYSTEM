import express from "express";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response, NextFunction } from "express";

const h = vi.hoisted(() => ({ context: vi.fn(), retail: vi.fn(), inbox: vi.fn(), decision: vi.fn() }));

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
beforeEach(async () => {
  vi.resetAllMocks();
  const auth = await import("../server/auth");
  vi.spyOn(auth, "requireAuth").mockImplementation(
    vi
      .fn()
      .mockImplementation((req: Request, res: Response, next: NextFunction) =>
        req.get("X-Test-Role") ? next() : res.sendStatus(401)
      )
  );
  vi.spyOn(auth, "requireRole").mockImplementation(
    vi.fn().mockImplementation(
      (...roles: string[]) =>
        (req: Request, res: Response, next: NextFunction) =>
          roles.includes(req.get("X-Test-Role") ?? "") ? next() : res.sendStatus(403)
    )
  );
  const retailCompanyGuard = await import("../server/routes/retailCompanyGuard");
  vi.spyOn(retailCompanyGuard, "requireRetailCompany").mockImplementation(h.retail);
  const activeCompanyPermissionContext = await import("../server/services/security/activeCompanyPermissionContext");
  vi.spyOn(activeCompanyPermissionContext, "getActiveCompanyPermissionContext").mockImplementation(h.context);
  const onlineOrderActions = await import("../server/services/retail/onlineOrderActions");
  vi.spyOn(onlineOrderActions, "readOnlineOrderInbox").mockImplementation(h.inbox);
  const onlineOrderActionsDecisions = await import("../server/services/retail/onlineOrderActions");
  vi.spyOn(onlineOrderActionsDecisions, "decideOnlineOrder").mockImplementation(h.decision);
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
    expect(h.inbox).toHaveBeenCalledWith(31, { status: "expired", page: 2, search: "test" });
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
    expect(h.decision).toHaveBeenCalledWith(31, id, "authorized-staff", "rejected", "Not available");
    h.decision.mockRejectedValueOnce(new Error("Order unavailable or expired"));
    expect((await post({ decision: "approved" })).status).toBe(409);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});
