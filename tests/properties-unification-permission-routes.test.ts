/**
 * Behavioural replacements for the source-text checks that used to live in
 * tests/properties-unification-permissions.test.ts ("Phase 7 rental route
 * wiring"):
 *  - "protects posted and scheduled payment deletion after authentication"
 *    (centralRentalPaymentDeletionRoute.ts registers DELETE payments/:id and
 *    rentalPaymentsAccrualRoutes.ts registers DELETE payments/scheduled/:groupId
 *    with requireAuth, requireRentalDeletePermission)
 *  - "protects reconciliation with the active company role"
 *    (rentalRouteFactory.ts registers GET reconciliation with requireAuth,
 *    requireRentalReconciliationPermission)
 * -> registerRentalRoutes is mounted on a real Express app and driven with
 *    supertest. For each route: an unauthenticated request is refused before
 *    the active-company permission context is consulted; an authenticated
 *    request whose active-company role lacks the permission is refused with 403
 *    even though the session itself is privileged, and nothing is deleted or
 *    read; a permitted request reaches the handler. No database is used:
 *    authentication, the permission context, the deletion service, the
 *    reconciliation service and `db` are replaced at the module boundary.
 */
import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  permissionContext: vi.fn(),
  deleteGroup: vi.fn(),
  reconcile: vi.fn(),
  dbDelete: vi.fn(),
  returning: vi.fn(),
}));

vi.mock("../server/auth", async (importOriginal) => {
  const original = await importOriginal<typeof import("../server/auth")>();
  return {
    ...original,
    // Stand-in for the credential-aware session check: no signed-in user, no entry.
    requireAuth: (req: Request, res: Response, next: NextFunction) =>
      req.session?.userId ? next() : res.status(401).json({ message: "Unauthorized" }),
  };
});
vi.mock("../server/services/security/activeCompanyPermissionContext", async (importOriginal) => {
  const original = await importOriginal<typeof import("../server/services/security/activeCompanyPermissionContext")>();
  return { ...original, getActiveCompanyPermissionContext: mocks.permissionContext };
});
vi.mock("../server/services/rental/rentalPaymentDeletionService", async (importOriginal) => {
  const original = await importOriginal<typeof import("../server/services/rental/rentalPaymentDeletionService")>();
  return { ...original, deleteRentalPaymentGroup: mocks.deleteGroup };
});
vi.mock("../server/services/rental/rentalReconciliationService", async (importOriginal) => {
  const original = await importOriginal<typeof import("../server/services/rental/rentalReconciliationService")>();
  return { ...original, runRentalReconciliation: mocks.reconcile };
});
vi.mock("../server/db", () => ({
  db: {
    delete: (...args: unknown[]) => {
      mocks.dbDelete(...args);
      const chain = { where: () => chain, returning: mocks.returning };
      return chain;
    },
  },
  pool: {},
}));

import { registerRentalRoutes } from "../server/routes/rentalRouteFactory";

const PREFIX = "/api/properties/rental";

function appWithSession(session: Record<string, unknown> | null) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    // A previously privileged session: only the active-company context may authorize.
    (req as { session?: unknown }).session = session ? { ...session } : {};
    next();
  });
  registerRentalRoutes(app as never, "PROPERTIES", PREFIX, "Rental Income");
  app.use((error: Error, _req: Request, res: Response, _next: NextFunction) =>
    res.status(500).json({ message: error.message })
  );
  return app;
}

const signedIn = {
  userId: "user-1",
  username: "rania",
  currentRole: "Developer",
  canDeleteRecords: true,
  currentCompanyId: 13,
};

function activeContext(role: string, canDeleteRecords = false) {
  return { userId: "user-1", role, canDeleteRecords, companyId: 13 };
}

const routes = {
  deletePosted: () => ({ method: "delete" as const, path: `${PREFIX}/payments/41` }),
  deleteScheduled: () => ({ method: "delete" as const, path: `${PREFIX}/payments/scheduled/group-7` }),
  reconciliation: () => ({ method: "get" as const, path: `${PREFIX}/reconciliation?asOf=2026-06-15` }),
};

function send(session: Record<string, unknown> | null, route: keyof typeof routes) {
  const { method, path } = routes[route]();
  const req = request(appWithSession(session))[method](path);
  return method === "delete" ? req.send({}) : req;
}

function sideEffects() {
  return {
    deleteGroup: mocks.deleteGroup.mock.calls.length,
    dbDelete: mocks.dbDelete.mock.calls.length,
    reconcile: mocks.reconcile.mock.calls.length,
  };
}
const none = { deleteGroup: 0, dbDelete: 0, reconcile: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.deleteGroup.mockResolvedValue({ found: true, deletedCount: 2, paymentGroupId: "g-41" });
  mocks.returning.mockResolvedValue([{ id: 1 }, { id: 2 }]);
  mocks.reconcile.mockResolvedValue({ ok: true, rows: [] });
});

describe("rental payment deletion route wiring", () => {
  it.each(["deletePosted", "deleteScheduled"] as const)(
    "%s refuses an unauthenticated request before the permission check",
    async (route) => {
      const response = await send(null, route);
      expect(response.status).toBe(401);
      expect(mocks.permissionContext).not.toHaveBeenCalled();
      expect(sideEffects()).toEqual(none);
    }
  );

  it.each(["deletePosted", "deleteScheduled"] as const)(
    "%s refuses a privileged session whose active-company role lost delete permission",
    async (route) => {
      mocks.permissionContext.mockResolvedValue(activeContext("Manager", false));
      const response = await send(signedIn, route);
      expect(response.status).toBe(403);
      expect(response.body.message).toBe("You do not have permission to delete rental payments");
      expect(mocks.permissionContext).toHaveBeenCalledOnce();
      expect(sideEffects()).toEqual(none);
    }
  );

  it("deletes a posted payment group when the active company grants deletion", async () => {
    mocks.permissionContext.mockResolvedValue(activeContext("Manager", true));
    const response = await send(signedIn, "deletePosted");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true, deletedCount: 2, paymentGroupId: "g-41" });
    expect(mocks.deleteGroup).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: 13, module: "PROPERTIES", paymentId: 41 })
    );
  });

  it("cancels a scheduled payment group when the active company grants deletion", async () => {
    mocks.permissionContext.mockResolvedValue(activeContext("Owner"));
    const response = await send(signedIn, "deleteScheduled");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ cancelled: 2, groupId: "group-7" });
    expect(mocks.dbDelete).toHaveBeenCalledOnce();
  });
});

describe("rental reconciliation route wiring", () => {
  it("refuses an unauthenticated request before the permission check", async () => {
    const response = await send(null, "reconciliation");
    expect(response.status).toBe(401);
    expect(mocks.permissionContext).not.toHaveBeenCalled();
    expect(mocks.reconcile).not.toHaveBeenCalled();
  });

  it.each(["Owner", "Manager"])("refuses an active-company %s despite a Developer session", async (role) => {
    mocks.permissionContext.mockResolvedValue(activeContext(role, true));
    const response = await send(signedIn, "reconciliation");
    expect(response.status).toBe(403);
    expect(response.body.message).toBe("Administrator or Developer role required");
    expect(mocks.reconcile).not.toHaveBeenCalled();
  });

  it.each(["Admin", "Developer"])("runs the reconciliation for an active-company %s", async (role) => {
    mocks.permissionContext.mockResolvedValue(activeContext(role));
    const response = await send(signedIn, "reconciliation");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ok: true, rows: [] });
    expect(mocks.reconcile).toHaveBeenCalledWith(13, "PROPERTIES", "2026-06-15");
  });
});
