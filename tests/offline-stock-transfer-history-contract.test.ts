import express from "express";
import request from "supertest";
import { defined } from "@shared/defined";
import { computeEffectivePermissions } from "@shared/effectivePermissions";
import { appWithRoutes, registeredRoutes } from "./helpers/routeCapture";
import { describe, expect, it } from "vitest";
import { REQUIRED_PERMISSION_METADATA } from "../server/lib/permissionMiddleware";
import { registerStockTransferReadRoutes } from "../server/routes/fiscal-transfers/reads";
import { sanitizeOfflineSnapshotBody } from "../client/src/lib/offline/sanitizeOfflineSnapshot";
import { createStockTransferHistoryViewPolicy } from "../server/services/security/stockTransferHistoryViewPolicy";

describe("offline stock transfer history contract", () => {
  it("keeps the list behind auth and the existing inventory permission", () => {
    const routes = registeredRoutes(appWithRoutes(registerStockTransferReadRoutes));
    const route = routes.find((value) => value.path === "/api/stock-transfers/list");
    expect(route?.handlers[0]?.name).toBe("requireAuth");
    expect(Reflect.get(defined(route?.handlers[1], "permission handler"), REQUIRED_PERMISSION_METADATA)).toBe(
      "mod_inventory"
    );
    expect(route?.handlers[2]?.name).toBe("requireStockTransferHistoryView");
  });
  it("denies a module-authorized user whose transfer-page view is denied", async () => {
    const middleware = createStockTransferHistoryViewPolicy({
      context: async () => ({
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
      }),
      permissions: async (companyId, userId) =>
        computeEffectivePermissions({
          companyId,
          userId,
          role: "Manager",
          legacyModules: { mod_inventory: true },
          enforcementEnabled: true,
          v2: {
            available: true,
            mode: "active",
            revision: 1,
            roleRules: [],
            userRules: [{ resource: "erp.stock_transfers", action: "view", decision: "deny" }],
          },
        }),
    });
    const app = express();
    app.get("/transfers", middleware, (_req, res) => res.sendStatus(200));
    const response = await request(app).get("/transfers").expect(403);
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
