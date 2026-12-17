import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { LEGACY_MODULE_KEYS, computeEffectivePermissions } from "@shared/effectivePermissions";
import { REQUIRED_PERMISSION_METADATA } from "../server/lib/permissionMiddleware";
import { registerStockTransferReadRoutes } from "../server/routes/fiscal-transfers/reads";
import { sanitizeOfflineSnapshotBody } from "../client/src/lib/offline/sanitizeOfflineSnapshot";
import { createStockTransferHistoryViewPolicy } from "../server/services/security/stockTransferHistoryViewPolicy";
import type { ActiveCompanyPermissionContext } from "../server/services/security/activeCompanyPermissionContext";
import { appWithRoutes, routeChains } from "./helpers/routeCapture";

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
  canAccessCustomers: true,
  canDeleteRecords: false,
};

describe("offline stock transfer history contract", () => {
  it("keeps the list behind auth and the existing inventory permission", () => {
    const handlers = routeChains(appWithRoutes(registerStockTransferReadRoutes)).get("GET /api/stock-transfers/list");
    expect(handlers?.[0]?.name).toBe("requireAuth");
    expect(handlers && Reflect.get(handlers[1], REQUIRED_PERMISSION_METADATA)).toBe("mod_inventory");
    expect(handlers?.[2]?.name).toBe("requireStockTransferHistoryView");
  });
  it("denies a module-authorized user whose transfer-page view is denied", async () => {
    // The inventory module is granted; only the active V2 rule denies the transfer page.
    const middleware = createStockTransferHistoryViewPolicy({
      context: async () => limitedManager,
      permissions: async (companyId, userId) =>
        computeEffectivePermissions({
          companyId,
          userId,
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
        }),
    });
    let passed = false;
    const app = express();
    app.get("/api/stock-transfers/list", middleware, (_req, res) => {
      passed = true;
      res.json([]);
    });
    const response = await request(app).get("/api/stock-transfers/list");
    expect(passed).toBe(false);
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: "STOCK_TRANSFER_VIEW_DENIED" });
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
