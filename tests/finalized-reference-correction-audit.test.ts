import { beforeEach, expect, it, vi } from "vitest";
import type { Request } from "express";
import { toMoney } from "../server/lib/money";
import { applyFinalizedReferenceCorrection as apply } from "../server/routes/factory/customer-orders/bale-scanning/finalized-reference-correction";

const f = vi.hoisted(() => ({
  audit: vi.fn(),
  freeze: vi.fn(),
  lock: vi.fn(),
  insert: vi.fn(),
  reverse: vi.fn(),
  transaction: vi.fn(),
}));
vi.mock("../server/db", () => ({ db: { transaction: f.transaction } }));
vi.mock("../server/routes/factory/customer-orders/bale-scanning/registerFinalizedReturnReadRoutes", () => ({
  company: () => 1,
  id: Number,
}));
vi.mock("../server/services/factory/customer-orders/bale-scanning/finalized-reference-eligibility", () => ({
  lockCorrectionInputsTx: f.lock,
  refuse: (message: string) => {
    throw new Error(message);
  },
}));
vi.mock("../server/services/factory/customer-orders/bale-scanning/finalized-reference-pricing", () => ({
  priceCorrectionTx: () => ({ article: "A", line: { id: 1, totalPrice: "10" }, qty: 0, value: toMoney(0) }),
}));
vi.mock("../server/services/invoice-document/factoryInvoiceDocumentService", () => ({
  freezeCanonicalInvoiceDocument: f.freeze,
}));
vi.mock("../server/services/audit/auditService", () => ({ writeAuditEvent: f.audit }));
vi.mock("../server/routes/factory/customer-orders/priority-auto-allocation/priorityAutoAllocation", () => ({
  reversePriorityAllocationForDeletedBaleTx: f.reverse,
}));
vi.mock("../server/routes/factory/customer-orders/shared/orderChargeLedger", () => ({
  syncOrderTotalsTx: vi.fn(),
  recalculateFinalizedOrderChargesTx: vi.fn(),
}));
vi.mock("../server/routes/factory/customer-orders/loadingDaybookAmount", () => ({
  syncLoadingStartedDaybookTotal: vi.fn(),
}));
const tx = {
  insert: () => ({ values: f.insert }),
  delete: () => ({ where: vi.fn() }),
  update: () => ({ set: () => ({ where: vi.fn() }) }),
};
const request = (session: object = {}, overrides: object = {}) =>
  ({
    session,
    body: {
      orderId: 2,
      referenceCorrection: { action: "remove", reference: "REF" },
      reason: "Physical correction",
      expectedTotal: "30",
      confirmReturn: true,
      ...overrides,
    },
  }) as Request;
const inputs = {
  order: { invoiceNumber: "IV", subtotalBales: "30" },
  original: toMoney(30),
  bale: { id: 3, referenceNumber: "REF" },
  existing: { id: 4, baleReference: "REF" },
  assignments: [3, 5],
};
const doc = { totalQtyBales: 1, subtotalBales: "20", grandTotal: "20" };
beforeEach(() => {
  vi.clearAllMocks();
  f.transaction.mockImplementation((work: (db: typeof tx) => Promise<unknown>) => work(tx));
  f.lock.mockResolvedValue(inputs);
  f.freeze.mockResolvedValue(doc);
});
it.each([{ reason: null }, { expectedTotal: null }])(
  "rejects missing evidence %o before the write transaction",
  async (patch) => {
    await expect(apply(request({}, patch))).rejects.toThrow(/Select the invoice/);
    expect(f.transaction).not.toHaveBeenCalled();
  }
);
it("does not remove an assignment that disappeared under lock", async () => {
  f.lock.mockResolvedValueOnce({ ...inputs, existing: null });
  await expect(apply(request())).rejects.toThrow(/no longer belongs/);
  expect(f.insert).not.toHaveBeenCalled();
});
it.each([
  null,
  { ...doc, dispatchTrips: [{}] },
  { ...doc, totalQtyBales: 2 },
  { ...doc, subtotalBales: "19" },
  { ...doc, grandTotal: "21" },
])("aborts before audit on inconsistent export %o", async (result) => {
  f.freeze.mockResolvedValueOnce(result);
  await expect(apply(request())).rejects.toThrow(/could not be reconciled/);
  expect(f.audit).not.toHaveBeenCalled();
});
it.each([
  [{}, "admin", null],
  [{ userId: 7 }, "7", "7"],
  [{ username: "operator" }, "operator", null],
] as const)(
  "records removal attribution without inventing an audit identity for %o",
  async (session, actor, actorId) => {
    await expect(apply(request(session))).resolves.toMatchObject({ quantity: 1, revisedTotal: "20.00" });
    expect(f.insert).toHaveBeenCalledWith(
      expect.objectContaining({ removedByUsername: actor, removedByUserId: actorId })
    );
    expect(f.reverse).toHaveBeenCalledWith(tx, expect.objectContaining({ actor, actorId }));
    expect(f.audit).toHaveBeenCalledWith(
      expect.objectContaining({ userId: Reflect.get(session, "userId"), username: Reflect.get(session, "username") }),
      tx
    );
  }
);
