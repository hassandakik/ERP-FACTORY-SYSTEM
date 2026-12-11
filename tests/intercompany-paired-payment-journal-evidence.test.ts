import { describe, expect, it } from "vitest";
import { buildErpVoucherEntries } from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { matchesPairedPaymentEntries } from "../server/services/intercompany/verifyPairedPaymentJournals";

describe("paired payment journal evidence", () => {
  const usd = buildErpVoucherEntries([
    { bankAccountId: 14, debit: "150.00" },
    { ledgerAccountId: 23, credit: "150.00" },
  ]);
  it("accepts the exact lines in either order, including stored decimal padding", () => {
    expect(matchesPairedPaymentEntries(usd, usd)).toBe(true);
    expect(matchesPairedPaymentEntries([...usd].reverse(), usd)).toBe(true);
    expect(matchesPairedPaymentEntries([{ ...usd[0], debitAmount: "150.000000" }, usd[1]], usd)).toBe(true);
  });
  it("rejects changed account, debit, currency, missing evidence and extra lines", () => {
    for (const altered of [
      { ...usd[0], bankAccountId: 15 },
      { ...usd[0], customerId: 92 },
      { ...usd[0], debitAmount: "149.99" },
      { ...usd[0], transactionCurrency: "CFA" },
      { ...usd[0], baseDebitAmount: null },
      { ...usd[0], historicalExchangeRate: "1.01" },
      { ...usd[0], rateConvention: "TRANSACTION_PER_BASE" },
    ]) expect(matchesPairedPaymentEntries([altered, usd[1]], usd)).toBe(false);
    expect(matchesPairedPaymentEntries([usd[0], usd[0]], usd)).toBe(false);
    expect(matchesPairedPaymentEntries([...usd, usd[0]], usd)).toBe(false);
  });
  it("requires original native FX amount and rate, not merely the rounded USD amount", () => {
    const fx = buildErpVoucherEntries([
      { bankAccountId: 14, debit: "100", transaction: { currency: "CFA", amount: "60000", rate: "600" } },
      { supplierId: 23, credit: "100", transaction: { currency: "CFA", amount: "60000", rate: "600" } },
    ]);
    expect(matchesPairedPaymentEntries(fx, fx)).toBe(true);
    expect(matchesPairedPaymentEntries([{ ...fx[0], transactionDebitAmount: "60001" }, fx[1]], fx)).toBe(false);
    expect(matchesPairedPaymentEntries([{ ...fx[0], historicalExchangeRate: "601" }, fx[1]], fx)).toBe(false);
  });
});
