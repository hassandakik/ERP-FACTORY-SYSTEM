import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCompanyPermissionContext } from "../server/services/security/activeCompanyPermissionContext";
import type { RefSacLabelRequest } from "../shared/factoryRefSacLabels";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), audit: vi.fn(), render: vi.fn(), collision: vi.fn(),
}));
vi.mock("../server/db", () => ({ db: { transaction: mocks.transaction } }));
vi.mock("../server/services/audit/auditService", () => ({ writeAuditEvent: mocks.audit }));
vi.mock("../server/routes/barcodeImageBandwidthMiddleware", () => ({ renderBarcodeSvg: mocks.render }));
vi.mock("../server/services/factory/shared/refSacLabelCollision", () => ({ assertRefSacLabelReferencesUnambiguous: mocks.collision }));

import { prepareRefSacLabels } from "../server/services/factory/refSacLabels";

const ctx: ActiveCompanyPermissionContext = {
  userId: "test-user", companyId: 12, role: "Admin", developerBypass: false,
  assignedLocationId: 6, cashAccountId: null, posStation: null,
  canSellNegativeStock: false, posViewOnly: false, daybookEditDays: 0,
  canAccessCustomers: false, canDeleteRecords: true,
};
const all: RefSacLabelRequest = { expectedCompanyId: 12, selection: "all", layout: "sticker", includePrice: false };
const master = { id: 7, referenceNumber: "MB-7", productId: 4 };
const rows = [
  { referenceNumber: "REFSAC-1", weightKg: "20.125", sellingPrice: "80.00", currencyCode: "USD" },
  { referenceNumber: "REFSAC-2", weightKg: "39.875", sellingPrice: "110.00", currencyCode: "USD" },
];
const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L0 20"/></svg>';

function setup(options: { missingMaster?: boolean; rows?: typeof rows } = {}) {
  const lock = vi.fn(async () => options.missingMaster ? [] : [master]);
  const select = vi.fn((fields: Record<string, unknown>) => ({
    from: () => ({
      where: () => {
        if ("productId" in fields) return { for: lock };
        if ("articleCode" in fields) return { limit: async () => [{ name: "Cream", code: "CR", articleCode: "CRM" }] };
        if ("sellingPrice" in fields) return { orderBy: () => ({ limit: async () => [...(options.rows ?? rows)] }) };
        return { limit: async () => [{ name: "Factory A" }] };
      },
    }),
  }));
  const tx = { select };
  mocks.transaction.mockImplementation(async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx));
  return { tx, lock, select };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.render.mockResolvedValue(svg);
  mocks.collision.mockResolvedValue(undefined);
  mocks.audit.mockResolvedValue(undefined);
});

describe("REF SAC print job preparation", () => {
  it("uses server stock identity, excludes price by default, and audits preparation only", async () => {
    const h = setup();
    const result = await prepareRefSacLabels(ctx, 7, all, "Tester");
    expect(h.lock).toHaveBeenCalledWith("update");
    expect(result.labels.map((label) => label.referenceNumber)).toEqual(["REFSAC-1", "REFSAC-2"]);
    expect(result.labels.every((label) => label.price === null)).toBe(true);
    expect(mocks.render.mock.calls).toEqual([["REFSAC-1"], ["REFSAC-2"]]);
    expect(mocks.collision).toHaveBeenCalledWith(h.tx, 12, ["REFSAC-1", "REFSAC-2"]);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: "export", tableName: "factory_master_bales",
      changes: expect.objectContaining({ operation: { new: "REF_SAC_LABEL_PREPARED" } }),
    }), h.tx);
  });
  it("maintains requested order and includes exact price when explicitly requested", async () => {
    setup();
    const result = await prepareRefSacLabels(ctx, 7, {
      ...all, selection: "selected", references: ["REFSAC-2", "REFSAC-1"], includePrice: true,
    }, "Tester");
    expect(result.labels.map((label) => label.referenceNumber)).toEqual(["REFSAC-2", "REFSAC-1"]);
    expect(result.labels[0].price).toEqual({ sellingPrice: "110.00", currencyCode: "USD" });
  });
  it("refuses stale and missing selections, wrong company, and view-only writes", async () => {
    setup({ rows: [rows[0]] });
    await expect(prepareRefSacLabels(ctx, 7, {
      ...all, selection: "selected", references: ["REFSAC-1", "REFSAC-2"],
    }, "Tester")).rejects.toMatchObject({ statusCode: 409 });
    setup({ missingMaster: true });
    await expect(prepareRefSacLabels(ctx, 7, all, "Tester")).rejects.toMatchObject({ statusCode: 404 });
    await expect(prepareRefSacLabels(ctx, 7, { ...all, expectedCompanyId: 13 }, "Tester")).rejects.toMatchObject({ statusCode: 409 });
    await expect(prepareRefSacLabels({ ...ctx, posViewOnly: true }, 7, all, "Tester")).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.render).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("refuses barcode conflicts, render failures, and empty masters without recording a prepared job", async () => {
    setup();
    mocks.collision.mockRejectedValueOnce(new Error("collision"));
    await expect(prepareRefSacLabels(ctx, 7, all, "Tester")).rejects.toThrow("collision");
    expect(mocks.render).not.toHaveBeenCalled();
    mocks.render.mockRejectedValueOnce(new Error("render failed"));
    await expect(prepareRefSacLabels(ctx, 7, all, "Tester")).rejects.toThrow("render failed");
    setup({ rows: [] });
    await expect(prepareRefSacLabels(ctx, 7, all, "Tester")).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
