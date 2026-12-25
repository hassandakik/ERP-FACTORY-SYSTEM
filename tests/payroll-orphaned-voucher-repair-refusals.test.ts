/**
 * POST /api/factory/repair-orphaned-vouchers: what the route answers when the
 * repair must not run, or fails. The repair itself is covered against
 * PostgreSQL in payroll-orphaned-voucher-repair-route.test.ts; there the login
 * middleware refuses these sessions before the route's own checks are reached.
 */
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { retire } = vi.hoisted(() => ({ retire: vi.fn() }));
vi.mock("../server/services/payroll/orphanedPayrollVouchers", () => ({ retireOrphanedPayrollVouchers: retire }));
vi.mock("../server/auth", () => ({
  requireAuth: (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
}));

import { registerOrphanedVoucherRepairRoutes } from "../server/routes/payroll/worker-statement/repair";

const ROUTE = "/api/factory/repair-orphaned-vouchers";

function appWith(session: Record<string, unknown>) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { session });
    next();
  });
  registerOrphanedVoucherRepairRoutes(app);
  return app;
}

describe("orphaned payroll voucher repair refusals", () => {
  beforeEach(() => {
    retire.mockReset();
    retire.mockResolvedValue({ deletedPayrollVouchers: 1, deletedAdvanceVouchers: 2 });
  });

  it("refuses a session whose role is missing or not privileged", async () => {
    for (const currentRole of [undefined, "Accountant"]) {
      const res = await request(appWith({ userId: "u1", currentRole, currentCompanyId: 7 }))
        .post(ROUTE)
        .send({});
      expect(res.status).toBe(403);
      expect(res.body.message).toBe("Only Admin, Owner, or Developer can run ledger repair");
    }
    expect(retire).not.toHaveBeenCalled();
  });

  it("asks a privileged user without a company to select one", async () => {
    const res = await request(appWith({ userId: "u1", currentRole: "Admin" }))
      .post(ROUTE)
      .send({});
    expect(res.status).toBe(400);
    expect(retire).not.toHaveBeenCalled();
  });

  it("repairs the company of the session and reports both counts", async () => {
    const res = await request(appWith({ userId: "u1", currentRole: "Owner", currentCompanyId: 7 }))
      .post(ROUTE)
      .send({});
    expect(res.body).toEqual({
      message: "Ledger repair complete",
      deletedPayrollVouchers: 1,
      deletedAdvanceVouchers: 2,
      total: 3,
    });
    expect(retire).toHaveBeenCalledWith(7, expect.anything());
  });

  it("answers an error, not a success, when the repair fails", async () => {
    retire.mockRejectedValue(new Error("connection lost"));
    const res = await request(appWith({ userId: "u1", currentRole: "Admin", currentCompanyId: 7 }))
      .post(ROUTE)
      .send({});
    expect(res.status).toBe(500);
    expect(res.body.message).not.toBe("Ledger repair complete");
  });
});
