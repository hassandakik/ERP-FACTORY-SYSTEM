import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { requirePrivilegedOperation } from "../server/services/security/privilegedOperationEnforcementAdapter";
import type { SessionData } from "express-session";
import { type RequestDouble } from "./helpers/routeCapture";

/** A request double whose header lookup answers plain header names (never `set-cookie`). */
type HeaderRequestDouble = Omit<RequestDouble, "get"> & { get?(name: string): string | undefined };

/** The response members the adapter touches: `status(code).json(body)`. */
interface StatusResponse {
  status: (code: number) => { json: (body: unknown) => unknown };
}

function harness(body: Record<string, unknown>, session: Partial<SessionData> = {}) {
  const request: HeaderRequestDouble = {
    body,
    ip: "127.0.0.1",
    method: "POST",
    path: "/api/admin/inventory-rebuild",
    get: vi.fn(() => "vitest"),
    session: {
      userId: "user-1",
      currentRole: "Admin",
      currentCompanyId: 10,
      passwordConfirmedAt: 999_000,
      securityPermissions: ["administration.repair"],
      securityPermissionsCompanyId: 10,
      ...session,
    },
  };
  const req = request as Request;
  const status = vi.fn();
  const json = vi.fn();
  const response: StatusResponse = { status: status.mockReturnValue({ json }) };
  const res = response as Response;
  const next = vi.fn();
  return { req, res, next, status, json };
}

const middleware = requirePrivilegedOperation({
  domain: "inventory",
  action: "inventory.rebuild",
  kind: "recalculate",
  requiredPermission: "administration.repair",
  sourceType: "inventory-rebuild-request",
  expectedConfirmationToken: (companyId) => `REBUILD-INVENTORY:${companyId}`,
  allowDryRun: true,
});

describe("privileged operation enforcement adapter", () => {
  it("allows the default dry-run without destructive confirmation", async () => {
    const h = harness({});
    await middleware(h.req, h.res, h.next);
    expect(h.next).toHaveBeenCalledOnce();
    expect(h.status).not.toHaveBeenCalled();
  });

  it("denies an apply without the required safety metadata", async () => {
    const h = harness({ dryRun: false });
    await middleware(h.req, h.res, h.next);
    expect(h.status).toHaveBeenCalledWith(403);
    expect(h.json).toHaveBeenCalledWith({ code: "ROLE_FORBIDDEN", message: "Forbidden" });
    expect(h.next).not.toHaveBeenCalled();
  });

  it("allows a fully confirmed same-company apply", async () => {
    const now = Date.now();
    const h = harness(
      {
        dryRun: false,
        reason: "Rebuild inventory after reviewed transfer flag drift",
        confirmationToken: "REBUILD-INVENTORY:10",
        idempotencyKey: "inventory-rebuild:10:2026-07-18:v1",
        sourceId: "inventory-diagnostic-2026-07-18",
      },
      { passwordConfirmedAt: now - 1_000 }
    );
    await middleware(h.req, h.res, h.next);
    expect(h.next).toHaveBeenCalledOnce();
    expect(h.status).not.toHaveBeenCalled();
  });

  it("denies a wrong confirmation token without leaking the reason", async () => {
    const h = harness({
      dryRun: false,
      reason: "Reviewed repair",
      confirmationToken: "wrong",
      idempotencyKey: "inventory-rebuild:10:v1",
      sourceId: "diagnostic-1",
    });
    await middleware(h.req, h.res, h.next);
    expect(h.status).toHaveBeenCalledWith(403);
    expect(h.json).toHaveBeenCalledWith({ code: "ROLE_FORBIDDEN", message: "Forbidden" });
  });

  it("denies explicit permission sets that omit the route permission", async () => {
    const h = harness(
      {
        dryRun: false,
        reason: "Reviewed repair",
        confirmationToken: "REBUILD-INVENTORY:10",
        idempotencyKey: "inventory-rebuild:10:v1",
        sourceId: "diagnostic-1",
      },
      { securityPermissions: ["security.anomalies.read"], securityPermissionsCompanyId: 10 }
    );
    await middleware(h.req, h.res, h.next);
    expect(h.status).toHaveBeenCalledWith(403);
    expect(h.next).not.toHaveBeenCalled();
  });
});
