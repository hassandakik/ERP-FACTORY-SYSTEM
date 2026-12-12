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
 * -> registerRentalRoutes is mounted on a real Express app, with the real
 *    requireAuth and permission guards, and driven with supertest. For each
 *    route: an unauthenticated request is refused before the active-company
 *    permission context is consulted; an authenticated request whose
 *    active-company role lacks the permission is refused with 403 even though
 *    the session itself is privileged, and no SQL is issued; a permitted request
 *    reaches the handler and its service, scoped to the active company.
 *
 * No module mocks. The active-company context is supplied the way
 * getActiveCompanyPermissionContext caches it on the request (a counting getter
 * records whether it was consulted), and the physical pool's `connect` hands out
 * a recording client, so every statement - drizzle or raw - is observed without
 * a database.
 */
import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pool } from "../server/db";
import { registerRentalRoutes } from "../server/routes/shared/rentalRouteFactory";

const PREFIX = "/api/properties/rental";

type Statement = { text: string; values: unknown[] };
type Responder = (statement: Statement, rowMode: string | undefined) => unknown[] | undefined;

let statements: Statement[] = [];
let respond: Responder = () => undefined;
let contextReads = 0;

/** Every lease from the physical pool is this client; it records SQL and answers from `respond`. */
function recordingClient() {
  return {
    query: async (config: unknown, maybeValues?: unknown[]) => {
      const cfg =
        typeof config === "string" ? { text: config, values: maybeValues } : (config as Record<string, unknown>);
      const statement = { text: String(cfg.text), values: (cfg.values as unknown[]) ?? maybeValues ?? [] };
      statements.push(statement);
      const rows = respond(statement, cfg.rowMode as string | undefined) ?? [];
      return { rows, rowCount: rows.length, fields: [], command: "" };
    },
    release: () => undefined,
  };
}

/** Application statements against rental tables (scope set-up statements are ignored). */
function rentalStatements() {
  return statements.filter((s) => /property_|vouchers|voucher_entries/i.test(s.text));
}

function appWithSession(session: Record<string, unknown> | null, context: Record<string, unknown> | null) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    // A previously privileged session: only the active-company context may authorize.
    (req as { session?: unknown }).session = session ? { ...session, destroy: (cb: () => void) => cb() } : {};
    Object.defineProperty(req, "_activeCompanyPermissionContext", {
      configurable: true,
      get: () => {
        contextReads += 1;
        return context ?? undefined;
      },
      set: () => undefined,
    });
    next();
  });
  registerRentalRoutes(app as never, "PROPERTIES", PREFIX, "Rental Income");
  app.use((error: Error, _req: Request, res: Response, _next: NextFunction) =>
    res.status(500).json({ message: error.message })
  );
  return app;
}

function signedIn() {
  const now = Date.now();
  return {
    userId: "user-1",
    username: "rania",
    currentRole: "Developer",
    canDeleteRecords: true,
    currentCompanyId: 13,
    createdAt: now,
    lastSeenAt: now,
    absoluteExpiresAt: now + 60 * 60 * 1000,
    credentialVersion: 0,
    activeCredentialVersion: 0,
    credentialVersionCheckedAt: now,
  };
}

function activeContext(role: string, canDeleteRecords = false) {
  return {
    userId: "user-1",
    companyId: 13,
    role,
    developerBypass: false,
    assignedLocationId: null,
    cashAccountId: null,
    posStation: null,
    canSellNegativeStock: false,
    posViewOnly: false,
    daybookEditDays: 0,
    canAccessCustomers: false,
    canDeleteRecords,
  };
}

const routes = {
  deletePosted: { method: "delete" as const, path: `${PREFIX}/payments/41` },
  deleteScheduled: { method: "delete" as const, path: `${PREFIX}/payments/scheduled/group-7` },
  reconciliation: { method: "get" as const, path: `${PREFIX}/reconciliation?asOf=2026-06-15` },
};

function send(
  session: Record<string, unknown> | null,
  context: Record<string, unknown> | null,
  route: keyof typeof routes
) {
  const { method, path } = routes[route];
  const req = request(appWithSession(session, context))[method](path);
  return method === "delete" ? req.send({}) : req;
}

beforeEach(() => {
  statements = [];
  respond = () => undefined;
  contextReads = 0;
  vi.spyOn(pool, "connect").mockImplementation((async () => recordingClient()) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("rental payment deletion route wiring", () => {
  it.each(["deletePosted", "deleteScheduled"] as const)(
    "%s refuses an unauthenticated request before the permission check",
    async (route) => {
      const response = await send(null, activeContext("Owner", true), route);
      expect(response.status).toBe(401);
      expect(contextReads).toBe(0);
      expect(rentalStatements()).toEqual([]);
    }
  );

  it.each(["deletePosted", "deleteScheduled"] as const)(
    "%s refuses a privileged session whose active-company role lost delete permission",
    async (route) => {
      const response = await send(signedIn(), activeContext("Manager", false), route);
      expect(response.status).toBe(403);
      expect(response.body.message).toBe("You do not have permission to delete rental payments");
      expect(contextReads).toBeGreaterThan(0);
      expect(rentalStatements()).toEqual([]);
    }
  );

  it("looks up the posted payment group in the active company when deletion is granted", async () => {
    const response = await send(signedIn(), activeContext("Manager", true), "deletePosted");
    // The recording database holds no payments, so the service reports the group as missing.
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: "Payment not found" });
    const lookups = rentalStatements().filter((s) => /from "property_payments"/i.test(s.text));
    expect(lookups.length).toBeGreaterThan(0);
    expect(lookups[0].values).toEqual(expect.arrayContaining([41, 13]));
    expect(lookups.some((s) => s.values.includes("PROPERTIES"))).toBe(true);
  });

  it("cancels a scheduled payment group when the active company grants deletion", async () => {
    respond = ({ text }, rowMode) =>
      /^delete from "property_payments"/i.test(text)
        ? rowMode === "array"
          ? [[1], [2]]
          : [{ id: 1 }, { id: 2 }]
        : undefined;
    const response = await send(signedIn(), activeContext("Owner"), "deleteScheduled");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ cancelled: 2, groupId: "group-7" });
    const deletes = rentalStatements().filter((s) => /^delete from "property_payments"/i.test(s.text));
    expect(deletes).toHaveLength(1);
    expect(deletes[0].values).toEqual(expect.arrayContaining([13, "PROPERTIES", "group-7"]));
  });
});

describe("rental reconciliation route wiring", () => {
  it("refuses an unauthenticated request before the permission check", async () => {
    const response = await send(null, activeContext("Admin"), "reconciliation");
    expect(response.status).toBe(401);
    expect(contextReads).toBe(0);
    expect(rentalStatements()).toEqual([]);
  });

  it.each(["Owner", "Manager"])("refuses an active-company %s despite a Developer session", async (role) => {
    const response = await send(signedIn(), activeContext(role, true), "reconciliation");
    expect(response.status).toBe(403);
    expect(response.body.message).toBe("Administrator or Developer role required");
    expect(rentalStatements()).toEqual([]);
  });

  it.each(["Admin", "Developer"])("runs the reconciliation for an active-company %s", async (role) => {
    const response = await send(signedIn(), activeContext(role), "reconciliation");
    // An empty company reconciles cleanly.
    expect(response.status).toBe(200);
    expect(response.body.counts.total).toBe(0);
    const checks = rentalStatements();
    expect(checks.length).toBeGreaterThan(0);
    // Every check is scoped to the active company; module checks also to PROPERTIES.
    for (const check of checks) expect(check.values[0]).toBe(13);
    expect(checks.filter((check) => check.values[1] === "PROPERTIES").length).toBeGreaterThan(0);
    expect(checks.some((check) => check.values.includes("2026-06-15"))).toBe(true);
  });
});
