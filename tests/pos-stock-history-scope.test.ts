import { describe, expect, it, vi } from "vitest";
import express, { type Request } from "express";
import request from "supertest";
import { posInventoryHistoryGuards } from "../server/routes/stock-summary-location/posInventoryCostBoundary";

vi.mock("../server/auth", () => ({ requireAuth: vi.fn(), checkPOSLocation: vi.fn() }));
vi.mock("../server/db", () => ({ db: {} }));
vi.mock("../server/storage", () => ({
  storage: {
    getLocationById: async () => ({ companyId: 7 }),
    getStockItemById: async (id: number) => ({ companyId: id === 8985 ? 7 : 8 }),
  },
}));
vi.mock("../server/services/security/namedPermissionService", () => ({
  hydrateSessionNamedPermissions: async () => [],
}));
vi.mock("../server/services/security/filterReportReadAccess", () => ({
  requireErpFinancialReportAccess: vi.fn(),
}));
vi.mock("../server/lib/permissionContextReply", () => ({ replyToPermissionContextError: () => false }));
vi.mock("../server/services/security/activeCompanyPermissionContext", () => ({
  getActiveCompanyPermissionContext: async (req: Request) => ({
    role: req.session.currentRole,
    companyId: 7,
    assignedLocationId: 100,
  }),
}));

// Requests pass the last guard only; the session role's location check comes before it.
async function history(role = "POS", sessionRole = role, item = "8985") {
  const app = express();
  app.get(
    "/:locationId/:stockItemId",
    (req, _res, next) => {
      Object.assign(req, { session: { currentCompanyId: 7, currentRole: role }, user: { role: sessionRole } });
      next();
    },
    posInventoryHistoryGuards[2],
    (_req, res) => res.json({ monthlyData: [{ inwardQty: 3, inwardValue: 45 }] })
  );
  return request(app).get(`/158/${item}`);
}

describe("stock movement at an additional assigned POS location", () => {
  it("allows the inventory location while redacting costs", async () => {
    const { status, body } = await history();
    expect(status).toBe(200);
    expect(body).toEqual({ costVisible: false, monthlyData: [{ inwardQty: 3, inwardValue: 0 }] });
  });

  it("keeps ERP location restrictions and rejects a stale session role", async () => {
    expect((await history("Manager")).status).toBe(403);
    expect((await history("POS", "Manager")).status).toBe(403);
  });

  it("rejects another company's item", async () => {
    expect((await history("POS", "POS", "8986")).status).toBe(404);
  });
});
