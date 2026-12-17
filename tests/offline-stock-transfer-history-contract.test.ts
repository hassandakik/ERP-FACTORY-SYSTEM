import type { Request, Response } from "express";
import { describe, expect, it } from "vitest";
import { computeEffectivePermissions, effectiveDecisionFor, LEGACY_MODULE_KEYS } from "@shared/effectivePermissions";
import { REQUIRED_PERMISSION_METADATA } from "../server/lib/permissionMiddleware";
import { registerStockTransferReadRoutes } from "../server/routes/fiscal-transfers/reads";
import { sanitizeOfflineSnapshotBody } from "../client/src/lib/offline/sanitizeOfflineSnapshot";
import { createStockTransferHistoryViewPolicy } from "../server/services/security/stockTransferHistoryViewPolicy";
import type { ActiveCompanyPermissionContext } from "../server/services/security/activeCompanyPermissionContext";
import { captureRoutes, type RegisteredHandler, type RequestDouble, type ResponseDouble } from "./helpers/fakeRouteApp";

const permissionOf = (handler: RegisteredHandler | undefined) =>
  handler && REQUIRED_PERMISSION_METADATA in handler ? handler[REQUIRED_PERMISSION_METADATA] : undefined;

const limitedManager: ActiveCompanyPermissionContext = {
  companyId: 7,
  userId: "limited",
  role: "Manager",
  developerBypass: false,
  assignedLocationId: null,
  cashAccountId: null,
  posStation: null,
  canSellNegativeStock: false,
  posViewOnly: false,
  daybookEditDays: 0,
  canAccessCustomers: false,
  canDeleteRecords: false,
};

describe("offline stock transfer history contract", () => {
  it("keeps the list behind auth and the existing inventory permission", () => {
    const handlers = captureRoutes(registerStockTransferReadRoutes).get("GET /api/stock-transfers/list");
    expect(handlers?.[0]?.name).toBe("requireAuth");
    expect(permissionOf(handlers?.[1])).toBe("mod_inventory");
    expect(handlers?.[2]?.name).toBe("requireStockTransferHistoryView");
  });
  it("denies a module-authorized user whose transfer-page view is denied", async () => {
    const matrix = computeEffectivePermissions({
      companyId: 7,
      userId: "limited",
      role: "Manager",
      legacyModules: Object.fromEntries(LEGACY_MODULE_KEYS.map((key) => [key, true])),
      v2: {
        available: true,
        mode: "active",
        revision: 1,
        roleRules: [],
        userRules: [{ resource: "erp.stock_transfers", action: "view", decision: "deny" }],
      },
      enforcementEnabled: true,
    });
    expect(effectiveDecisionFor(matrix, "erp.stock_transfers", "view")?.allowed).toBe(false);
    const middleware = createStockTransferHistoryViewPolicy({
      context: async () => limitedManager,
      permissions: async () => matrix,
    });
    let statusCode = 200;
    let body: unknown = null;
    const response: ResponseDouble = {};
    response.status = (code) => {
      statusCode = code;
      return response as Response;
    };
    response.json = (value) => {
      body = value;
      return response as Response;
    };
    const request: RequestDouble = {};
    let passed = false;
    await middleware(request as Request, response as Response, () => {
      passed = true;
    });
    expect(passed).toBe(false);
    expect(statusCode).toBe(403);
    expect(body).toMatchObject({ code: "STOCK_TRANSFER_VIEW_DENIED" });
  });
  it("minimizes dated rows and rejects unsupported query scope", () => {
    const [row] = JSON.parse(
      sanitizeOfflineSnapshotBody(
        "/api/stock-transfers/list?startDate=2026-12-01&endDate=2026-12-11",
        JSON.stringify([
          {
            transferId: 9,
            voucherNumber: "ST-1",
            voucherDate: "2026-12-10",
            notes: "private",
            totalAmount: 900,
            sourceLocationName: "A",
            destinationLocationName: "B",
            itemCount: 1,
            stockItemNames: ["Item"],
            inventoryApplied: true,
            createdAt: "2026-12-10T10:00:00Z",
          },
        ])
      )
    );
    expect(row).not.toHaveProperty("notes");
    expect(row).not.toHaveProperty("totalAmount");
    expect(row).not.toHaveProperty("transferId");
    expect(() => sanitizeOfflineSnapshotBody("/api/stock-transfers/list?page=2", "[]")).toThrow(
      "OFFLINE_STOCK_TRANSFER_HISTORY_SCOPE"
    );
  });
});
