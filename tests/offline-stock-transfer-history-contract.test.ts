import { describe, expect, it } from "vitest";
import { REQUIRED_PERMISSION_METADATA } from "../server/lib/permissionMiddleware";
import { registerStockTransferReadRoutes } from "../server/routes/fiscal-transfers/reads";
import { sanitizeOfflineSnapshotBody } from "../client/src/lib/offline/sanitizeOfflineSnapshot";
import { createStockTransferHistoryViewPolicy } from "../server/services/security/stockTransferHistoryViewPolicy";

describe("offline stock transfer history contract", () => {
  it("keeps the list behind auth and the existing inventory permission", () => {
    const routes: Array<{ path: string; handlers: Array<{ name: string } & Record<string, unknown>> }> = [];
    const app = {
      get(path: string, ...handlers: Array<{ name: string } & Record<string, unknown>>) {
        routes.push({ path, handlers });
      },
      post() {
        return undefined;
      },
      patch() {
        return undefined;
      },
      put() {
        return undefined;
      },
      delete() {
        return undefined;
      },
    };
    registerStockTransferReadRoutes(app as never);
    const route = routes.find((value) => value.path === "/api/stock-transfers/list");
    expect(route?.handlers[0]?.name).toBe("requireAuth");
    expect(route?.handlers[1]?.[REQUIRED_PERMISSION_METADATA]).toBe("mod_inventory");
    expect(route?.handlers[2]?.name).toBe("requireStockTransferHistoryView");
  });
  it("denies a module-authorized user whose transfer-page view is denied", async () => {
    const middleware = createStockTransferHistoryViewPolicy({
      context: async () => ({ companyId: 7, userId: "limited", role: "Manager", developerBypass: false }) as never,
      permissions: async () => ({ decisions: { "erp.stock_transfers": { view: { allowed: false } } } }) as never,
    });
    const response = {
      statusCode: 200,
      body: null as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(body: unknown) {
        this.body = body;
        return this;
      },
    };
    let passed = false;
    await middleware({} as never, response as never, () => {
      passed = true;
    });
    expect(passed).toBe(false);
    expect(response.statusCode).toBe(403);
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
