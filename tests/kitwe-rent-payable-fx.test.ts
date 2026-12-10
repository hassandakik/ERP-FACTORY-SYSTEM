import { describe, it, expect, vi } from "vitest";
import type { DbTransaction } from "../server/db";
import { priceKitwePaymentWithRealizedFx } from "../server/services/rental/kitweRentPayableSettlement";

vi.mock("../server/services/accounting/system-accounts/systemAccounts", () => ({
  ensureSystemAccounts: vi.fn(async () => [{ state: "ok", accountId: 3 }]),
}));

const tx = {} as DbTransaction;
describe("Kitwe House settlement of accrued ZMW rent", () => {
  it.each([
    ["23", "565.217391", "0", "25.691700"],
    ["21", "619.047619", "28.138528", "0"],
  ])("clears at the booked rate and records only the USD FX difference (%s)", async (rate, cash, fxDr, fxCr) => {
    const result = await priceKitwePaymentWithRealizedFx(tx, [
      { ledgerAccountId: 1, credit: "13000", transaction: { currency: "ZMW", amount: "13000", rate } },
      { ledgerAccountId: 2, debit: "13000", transaction: { currency: "ZMW", amount: "13000", rate: "22" } },
    ]);
    expect(result).toHaveLength(3);
    expect(result[0]).toMatchObject({ transactionCurrency: "ZMW", transactionCreditAmount: "13000.000000", creditAmount: cash });
    expect(result[1]).toMatchObject({ transactionCurrency: "ZMW", transactionDebitAmount: "13000.000000", debitAmount: "590.909091" });
    expect(result[2]).toMatchObject({ ledgerAccountId: 3, transactionCurrency: "USD", debitAmount: fxDr, creditAmount: fxCr });
  });

  it("refuses a payment that does not balance in native ZMW", async () => {
    await expect(priceKitwePaymentWithRealizedFx(tx, [
      { ledgerAccountId: 1, credit: "13000", transaction: { currency: "ZMW", amount: "13000", rate: "23" } },
      { ledgerAccountId: 2, debit: "12000", transaction: { currency: "ZMW", amount: "12000", rate: "22" } },
    ])).rejects.toThrow("KITWE_RENT_SETTLEMENT_NATIVE_UNBALANCED");
  });
});
