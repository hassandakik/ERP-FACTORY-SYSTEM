import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  financial: vi.fn(),
  source: vi.fn(),
  rows: vi.fn(),
  charges: vi.fn(),
  assertChargeAccounts: vi.fn(),
  postVoucher: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("../server/services/factory/assertHardenedFinancialSchemaTx", () => ({
  assertChargeAccounts: mocks.assertChargeAccounts,
  assertHardenedFinancialSchemaTx: vi.fn(),
  lockTripOrder: vi.fn(),
  requireDate: vi.fn(),
  readFinancial: mocks.financial,
  readCharges: mocks.charges,
  rows: mocks.rows,
  writeAudit: mocks.audit,
  keyOf: vi.fn(),
  numberId: Number,
  money: (amount: string) => ({ gt: (minimum: number) => Number(amount) > minimum }),
  refuse: (code: string, message: string) => {
    throw Object.assign(new Error(message), { code });
  },
  TripFinancialPostingError: Error,
}));
vi.mock("../server/services/factory/dispatchTripFinancialSource", () => ({
  loadDispatchTripFinancialSource: mocks.source,
}));
vi.mock("../server/services/factory/dispatchTripFinancialPostingReversal", () => ({
  reverseDispatchTripFinancialTx: vi.fn(),
}));
vi.mock("../server/services/factory/factory-voucher-posting/factoryVoucherPosting", () => ({
  postFactoryVoucherTx: mocks.postVoucher,
}));
vi.mock("../server/services/accounting/perpetualInventory/customerLedgerAccount", () => ({
  customerLedgerAccountTx: vi.fn(),
}));
vi.mock("../server/services/accounting/perpetualInventory/linkedJournal", () => ({ ledgerAccountByCodeTx: vi.fn() }));
vi.mock("../server/routes/factory/customer-orders/loadingDispatchFinancialChargeModel", () => ({
  tripChargeFingerprint: () => "charges",
  buildTripChargePreview: () => ({ internalExpenseTotal: "0.00" }),
}));

import { postDispatchTripFinancialTx } from "../server/services/factory/dispatchTripFinancialPosting";

describe("Dispatch financial posting refuses unpriced bales", () => {
  const scope = { companyId: 1, orderId: 10, dispatchId: 27, userId: "owner", username: "owner" };
  const request = { postingDate: "2026-12-04", sourceFingerprint: "source", chargeFingerprint: "charges" };
  const execute = vi.fn();
  const txDouble: Pick<Parameters<typeof postDispatchTripFinancialTx>[0], "execute"> = { execute };
  const tx = txDouble as Parameters<typeof postDispatchTripFinancialTx>[0];

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.financial.mockResolvedValue(null);
    mocks.charges.mockResolvedValue([]);
    mocks.source.mockResolvedValue({
      sourceFingerprint: "source",
      bales: [
        { baleReference: "PRICED", lineTotal: "85.00" },
        { baleReference: "MISSING", lineTotal: "0.00" },
      ],
    });
  });

  it("rejects zero-price bales with their reference before any snapshot, voucher, or audit write", async () => {
    await expect(postDispatchTripFinancialTx(tx, scope, request)).rejects.toMatchObject({
      code: "TRIP_PRICE_UNRESOLVED",
      message: expect.stringContaining("MISSING"),
    });
    expect(execute).not.toHaveBeenCalled();
    expect(mocks.postVoucher).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.assertChargeAccounts).not.toHaveBeenCalled();
  });

  it("retains idempotent replay of an already-posted historical source", async () => {
    mocks.financial.mockResolvedValue({
      id: 5,
      status: "POSTED",
      postingRevision: 1,
      sourceFingerprint: "source",
      goodsSubtotal: "4326.85",
      billableChargesTotal: "0.00",
      discountTotal: "0.00",
      customerTotal: "4326.85",
    });
    mocks.rows.mockResolvedValue([{ voucherIds: [100], sourceFingerprint: "source" }]);
    await expect(postDispatchTripFinancialTx(tx, scope, request)).resolves.toMatchObject({
      replayed: true,
      voucherIds: [100],
    });
    expect(mocks.source).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(mocks.postVoucher).not.toHaveBeenCalled();
  });

  it("accepts positive prices returned by the controlled amendment before checking charge accounts", async () => {
    mocks.source.mockResolvedValue({
      sourceFingerprint: "source",
      bales: [
        { baleReference: "AMENDED-1", lineTotal: "80.00" },
        { baleReference: "AMENDED-2", lineTotal: "90.00" },
      ],
    });
    const reachedCharges = new Error("charge account validation reached");
    mocks.assertChargeAccounts.mockRejectedValue(reachedCharges);
    await expect(postDispatchTripFinancialTx(tx, scope, request)).rejects.toBe(reachedCharges);
    expect(mocks.assertChargeAccounts).toHaveBeenCalledOnce();
    expect(execute).not.toHaveBeenCalled();
  });
});
