import { describe, expect, it } from "vitest";
import { describeUnlinkPayments } from "../server/services/rental/hadiRentalUnlinkPreview";

const payment = (overrides: Partial<Parameters<typeof describeUnlinkPayments>[0][number]> = {}) => ({
  id: 1, companyId: 13, module: "PROPERTIES", amount: "5000.00",
  paymentDate: "2026-10-01", postingStatus: "POSTED", ledgerRowId: 10,
  voucherId: 21, validVoucher: 21, notes: null, ...overrides,
});

describe("HADI unlink preflight", () => {
  it("preserves the displayed total and separates company-owned payments", () => {
    const result = describeUnlinkPayments([
      payment(), payment({ id: 2, companyId: 1, module: "ERP", amount: "2500.50" }),
    ], "2026-11-30");
    expect(result.statementPaid).toBe("7500.50");
    expect(result.ownerPaid).toBe("5000.00");
    expect(result.payerPaid).toBe("2500.50");
  });

  it("does not count scheduled, void or future-dated payments as effective paid", () => {
    const result = describeUnlinkPayments([
      payment({ id: 1, postingStatus: "SCHEDULED", validVoucher: null }),
      payment({ id: 2, postingStatus: "VOID" }),
      payment({ id: 3, paymentDate: "2026-12-01" }),
    ], "2026-11-30");
    expect(result.statementPaid).toBe("0.00");
    expect(result.scheduledPaymentIds).toEqual([1]);
  });

  it("reports unverified vouchers, unexpected ownership and guarantee history without inventing a correction", () => {
    const result = describeUnlinkPayments([
      payment({ id: 1, validVoucher: null }),
      payment({ id: 2, companyId: 7 }),
      payment({ id: 3, ledgerRowId: null }),
    ], "2026-11-30");
    expect(result.missingVoucherPaymentIds).toEqual([1]);
    expect(result.otherCompanyPaymentIds).toEqual([2]);
    expect(result.guaranteePaymentIds).toEqual([3]);
  });
});
