import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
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

// Invoke the last middleware after the session role's location check.
async function history(role = "POS", sessionRole = role, item = "8985") {
  const req = {
    params: { locationId: "158", stockItemId: item },
    session: { currentCompanyId: 7, currentRole: role },
    user: { role: sessionRole },
  } as unknown as Request;
  const status = vi.fn().mockReturnThis();
  const json = vi.fn();
  const res = { status, json, setHeader: vi.fn() } as unknown as Response;
  await posInventoryHistoryGuards[2](req, res, () => {
    res.json({ monthlyData: [{ inwardQty: 3, inwardValue: 45 }] });
  });
  return { status, json };
}

describe("stock movement at an additional assigned POS location", () => {
  it("allows the inventory location while redacting costs", async () => {
    const { json } = await history();
    expect(json).toHaveBeenCalledWith({ costVisible: false, monthlyData: [{ inwardQty: 3, inwardValue: 0 }] });
  });

  it("keeps ERP location restrictions and rejects a stale session role", async () => {
    expect((await history("Manager")).status).toHaveBeenCalledWith(403);
    expect((await history("POS", "Manager")).status).toHaveBeenCalledWith(403);
  });

  it("rejects another company's item", async () => {
    expect((await history("POS", "POS", "8986")).status).toHaveBeenCalledWith(404);
  });
});
