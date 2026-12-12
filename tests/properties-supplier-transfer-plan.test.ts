import { describe, expect, it } from "vitest";
import { supplierTransferLegs, supplierTransferHoldReasons } from "../server/services/intercompany/payment-core/supplierTransferPlan";

describe("supplier statement cutover journal plan", () => {
  it("moves a credit payable without cash, expense, or opening balance edits", () => {
    expect(supplierTransferLegs("-30000.00")).toEqual({
      source: [{ supplier: "source", clearing: false, debit: "30000.00", credit: "0.00" }, { supplier: null, clearing: true, debit: "0.00", credit: "30000.00" }],
      target: [{ supplier: "target", clearing: false, debit: "0.00", credit: "30000.00" }, { supplier: null, clearing: true, debit: "30000.00", credit: "0.00" }],
    });
  });
  it("reverses direction for advances and posts nothing for zero", () => {
    const plan = supplierTransferLegs("750.01");
    expect(plan.source[0].credit).toBe("750.01");
    expect(plan.target[0].debit).toBe("750.01");
    expect(supplierTransferLegs("0.00")).toEqual({ source: [], target: [] });
    expect(() => supplierTransferLegs("0.001")).toThrow();
  });
  const input = {
    source: { id: 1, companyId: 10 }, target: { id: 2, companyId: 20 },
    sourceBalances: [{ companyId: 10, canonical: "-30.00", recomputed: "-30.00", byCurrency: [{ currency: "USD", debit: "70.00", credit: "100.00" }] }],
    targetBalances: [], postingDate: "2026-12-07", sourceCurrency: "USD", targetCurrency: "USD",
    sourceOpeningCurrency: null, targetOpeningCurrency: null, issues: [], futureOrOptional: false,
    duplicates: false, closed: false, previouslyTransferred: false, ledgerBasisMismatch: false,
  };
  it("holds cross-tenant balances instead of bypassing central posting ownership", () => {
    expect(supplierTransferHoldReasons(input)).toEqual([]);
    expect(supplierTransferHoldReasons({ ...input, sourceBalances: [{ ...input.sourceBalances[0], companyId: 30 }] })).toContain("foreign-posting-company-balance");
  });
  it("holds native exposure, stale source aliases, closed periods and duplicate evidence", () => {
    const reasons = supplierTransferHoldReasons({ ...input, sourceBalances: [{ ...input.sourceBalances[0], byCurrency: [{ currency: "ZMW", debit: "0", credit: "10" }] }],
      duplicates: true, closed: true, previouslyTransferred: true, futureOrOptional: true, ledgerBasisMismatch: true });
    expect(reasons).toEqual(expect.arrayContaining(["native-currency-exposure", "already-transferred", "closed-posting-period", "duplicate-evidence-review", "future-or-optional-voucher", "ledger-basis-mismatch"]));
  });
});
