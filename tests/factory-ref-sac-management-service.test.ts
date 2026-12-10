import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActiveCompanyPermissionContext } from "../server/services/security/activeCompanyPermissionContext";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("../server/db", () => ({ db: { transaction: mocks.transaction } }));
vi.mock("../server/services/audit/auditService", () => ({ writeAuditEvent: mocks.audit }));

import { generateRefSacs, updateRefSacPrice, voidRefSac } from "../server/services/factory/ref-sac-management/refSacManagement";
import { refSacGenerationDigest } from "../server/services/factory/ref-sac-management/refSacGenerationReceipt";

const ctx: ActiveCompanyPermissionContext = {
  userId: "test-user",
  companyId: 12,
  role: "Admin",
  developerBypass: false,
  assignedLocationId: 6,
  cashAccountId: null,
  posStation: null,
  canSellNegativeStock: false,
  posViewOnly: false,
  daybookEditDays: 0,
  canAccessCustomers: false,
  canDeleteRecords: true,
};

const request = {
  expectedCompanyId: ctx.companyId,
  requestId: "a".repeat(32),
  sacks: [{ weightKg: "20.125", sellingPrice: "50.00" }, { weightKg: "39.875", sellingPrice: "75.00" }],
};
const master = { id: 42, referenceNumber: "MB-42", originalWeightKg: "100.000" };
const created = request.sacks.map((row, index) => ({
  ...row, id: index + 1, referenceNumber: "REFSAC-" + (index + 1), currencyCode: "USD",
}));

type Fixture = {
  missingMaster?: boolean;
  receipt?: unknown;
  allocated?: string;
  sack?: { id: number; referenceNumber: string; weightKg: string; sellingPrice: string; currencyCode: string; createdAt: Date; voidedAt: Date | null };
};

function setup(fixture: Fixture = {}) {
  const parentLock = vi.fn(async () => fixture.missingMaster ? [] : [master]);
  const childLock = vi.fn(async () => fixture.sack ? [fixture.sack] : []);
  const select = vi.fn((fields: Record<string, unknown>) => ({
    from: () => ({
      where: () => {
        if ("originalWeightKg" in fields) return { for: parentLock };
        if ("changes" in fields) return { orderBy: () => ({ limit: async () => fixture.receipt ? [{ changes: fixture.receipt }] : [] }) };
        if ("availableCount" in fields) return {
          groupBy: () => ({ orderBy: async () => [{ currencyCode: "USD", weightKg: fixture.allocated ?? "0", sellingValue: "0", availableCount: 0 }] }),
        };
        return { for: childLock };
      },
    }),
  }));
  const insert = vi.fn(() => ({ values: (values: unknown) => { insertedValues(values); return { returning: async () => created }; } }));
  const insertedValues = vi.fn();
  const updatedValues = vi.fn();
  const update = vi.fn(() => ({
    set: (value: unknown) => {
      updatedValues(value);
      return { where: () => Object.assign(Promise.resolve([]), { returning: async () => [{ voidedAt: new Date() }] }) };
    },
  }));
  const tx = { select, insert, update };
  mocks.transaction.mockImplementation(async (callback: (transaction: typeof tx) => Promise<unknown>) => callback(tx));
  return { tx, parentLock, childLock, insert, insertedValues, update, updatedValues };
}

beforeEach(() => vi.clearAllMocks());

describe("REF SAC management service", () => {
  it("creates one atomic batch with inherited scope and a transaction-bound audit receipt", async () => {
    const h = setup();
    const result = await generateRefSacs(ctx, master.id, request, "Tester");
    expect(h.parentLock).toHaveBeenCalledWith("update");
    expect(h.insert).toHaveBeenCalledTimes(1);
    expect(h.insertedValues).toHaveBeenCalledWith(request.sacks.map((row) => ({
      ...row, companyId: ctx.companyId, masterBaleId: master.id, currencyCode: "USD", createdBy: ctx.userId,
    })));
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      tableName: "factory_ref_sacs", action: "create",
      changes: expect.objectContaining({ items: { new: created } }),
    }), h.tx);
    expect(result).toEqual({ references: ["REFSAC-1", "REFSAC-2"], createdCount: 2, replayed: false });
  });

  it("checks replay before capacity and never writes a duplicate batch", async () => {
    const h = setup({
      allocated: "100.000",
      receipt: { requestDigest: { new: refSacGenerationDigest(request.sacks) }, items: { new: created } },
    });
    await expect(generateRefSacs(ctx, master.id, request, "Tester")).resolves.toMatchObject({ replayed: true, createdCount: 2 });
    expect(h.insert).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
    await expect(generateRefSacs(ctx, master.id, { ...request, sacks: [{ weightKg: "1", sellingPrice: "2" }] }, "Tester")).rejects.toMatchObject({ statusCode: 409 });
    expect(h.insert).not.toHaveBeenCalled();
  });

  it("blocks overweight batches, missing parent, stale company and view-only writes", async () => {
    const h = setup({ allocated: "40.001" });
    await expect(generateRefSacs(ctx, master.id, request, "Tester")).rejects.toMatchObject({ statusCode: 409 });
    expect(h.insert).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
    const missing = setup({ missingMaster: true });
    await expect(generateRefSacs(ctx, master.id, request, "Tester")).rejects.toMatchObject({ statusCode: 404 });
    expect(missing.insert).not.toHaveBeenCalled();
    await expect(generateRefSacs({ ...ctx, posViewOnly: true }, master.id, request, "Tester")).rejects.toMatchObject({ statusCode: 403 });
    await expect(generateRefSacs(ctx, master.id, { ...request, expectedCompanyId: 13 }, "Tester")).rejects.toMatchObject({ statusCode: 409 });
  });

  it("refuses stale prices and prevents editing or re-voiding a voided sack", async () => {
    const sack = { ...created[0], createdAt: new Date("2026-11-28T00:00:00Z"), voidedAt: null };
    const h = setup({ sack });
    await expect(updateRefSacPrice(ctx, master.id, sack.id, { expectedCompanyId: 12, sellingPrice: "70", expectedSellingPrice: "49" }, "Tester")).rejects.toMatchObject({ statusCode: 409 });
    expect(h.update).not.toHaveBeenCalled();
    await updateRefSacPrice(ctx, master.id, sack.id, { expectedCompanyId: 12, sellingPrice: "70", expectedSellingPrice: "50" }, "Tester");
    expect(h.updatedValues).toHaveBeenCalledWith({ sellingPrice: "70" });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "update" }), h.tx);
    const voided = setup({ sack: { ...sack, voidedAt: new Date("2026-11-28T01:00:00Z") } });
    await expect(updateRefSacPrice(ctx, master.id, sack.id, { expectedCompanyId: 12, sellingPrice: "70", expectedSellingPrice: "50" }, "Tester")).rejects.toMatchObject({ statusCode: 409 });
    await expect(voidRefSac(ctx, master.id, sack.id, { expectedCompanyId: 12, reason: "Repeated request" }, "Tester")).resolves.toEqual({ referenceNumber: sack.referenceNumber });
    expect(voided.update).not.toHaveBeenCalled();
  });

  it("records the restored weight and reason on a first void", async () => {
    const sack = { ...created[0], createdAt: new Date("2026-11-28T00:00:00Z"), voidedAt: null };
    const h = setup({ sack });
    await voidRefSac(ctx, master.id, sack.id, { expectedCompanyId: 12, reason: "Wrong sack" }, "Tester");
    expect(h.updatedValues).toHaveBeenCalledWith(expect.objectContaining({ voidedBy: ctx.userId, voidedAt: expect.any(Date) }));
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      action: "void", reason: "Wrong sack", changes: expect.objectContaining({ returnedWeightKg: { new: sack.weightKg } }),
    }), h.tx);
  });

  it("does not return success when the transactional audit write fails", async () => {
    setup();
    mocks.audit.mockRejectedValueOnce(new Error("audit unavailable"));
    await expect(generateRefSacs(ctx, master.id, request, "Tester")).rejects.toThrow("audit unavailable");
  });
});
