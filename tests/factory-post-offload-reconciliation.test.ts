/**
 * Phase 5 post-offload voucher amounts. The end-to-end reconciliation of a
 * saved charge (dual-currency voucher entries, daybook link, inventory, report
 * keys, exact replay undo and audit) runs over HTTP in
 * tests/factory-post-offload-replay-chain.test.ts; its checks are unit-tested
 * in tests/factory-post-offload-reconcile-voucher-coverage.test.ts and
 * tests/post-offload-reconciliation-positive-path.test.ts, and the client's
 * report refetch in tests/ui/factory-api-request-behavior.test.ts.
 */
import { describe, expect, it } from "vitest";
import { normalizeFactoryVoucherEntryAmounts } from "../server/services/factory/factoryVoucherEntryAmounts";

describe("Phase 5 post-offload reconciliation", () => {
  it("normalizes USD voucher entries as base-currency identity amounts", () => {
    const normalized = normalizeFactoryVoucherEntryAmounts({
      transactionCurrency: "USD",
      transactionDebitAmount: "100",
      transactionCreditAmount: "0",
      fxRateToUsd: "1",
    });

    expect(normalized.rateConvention).toBe("IDENTITY");
    expect(normalized.transactionDebitAmount).toBe("100.000000");
    expect(normalized.baseDebitAmount).toBe("100.000000");
    expect(normalized.debitAmount).toBe(normalized.baseDebitAmount);
    expect(normalized.creditAmount).toBe("0.000000");
  });

  it("converts a factory foreign-currency amount with USD-per-unit FX", () => {
    const normalized = normalizeFactoryVoucherEntryAmounts({
      transactionCurrency: "EUR",
      transactionDebitAmount: "100",
      transactionCreditAmount: "0",
      fxRateToUsd: "1.2",
    });

    expect(normalized.rateConvention).toBe("BASE_PER_TRANSACTION");
    expect(normalized.historicalExchangeRate).toBe("1.2000000000");
    expect(normalized.baseDebitAmount).toBe("120.000000");
    expect(normalized.debitAmount).toBe("120.000000");
  });

  it("rejects invalid double-sided voucher entries", () => {
    expect(() =>
      normalizeFactoryVoucherEntryAmounts({
        transactionCurrency: "USD",
        transactionDebitAmount: "10",
        transactionCreditAmount: "10",
        fxRateToUsd: "1",
      })
    ).toThrow("exactly one positive debit or credit side");
  });
});
