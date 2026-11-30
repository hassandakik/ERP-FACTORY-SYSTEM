import { describe, expect, it } from "vitest";
import type { FxAgentAccountBalance } from "./accountTypes";
import { sumAccountGroupDisplayUsd } from "./accountGroupDisplayUsd";

const wallet: FxAgentAccountBalance = {
  state: { eur: "87079", usd: "0", eurBookUsd: "95185.96", totalBookUsd: "95185.96" },
  ledgerBookUsd: "95185.96",
  bookDifferenceUsd: "0",
  synchronized: true,
  currentRateUsdPerEur: "1.12",
  currentUsd: "97528.48",
};
const account = { balance: 95185.96, balanceSide: "Dr", fxWallet: wallet };

describe("account display group FX valuation", () => {
  it("uses the Settings-rate EUR valuation instead of historical USD without changing the ledger", () => {
    expect(sumAccountGroupDisplayUsd([account])).toBe(97528.48);
    expect(sumAccountGroupDisplayUsd([account, { balance: 1950, balanceSide: "Dr" }])).toBeCloseTo(99478.48, 2);
    expect(account.balance).toBe(95185.96);
    expect(account.fxWallet.state.eur).toBe("87079");
  });

  it("uses the provided current value including native USD, and nets credit balances", () => {
    const mixed = {
      ...account,
      fxWallet: { ...wallet, state: { ...wallet.state, usd: "500" }, currentUsd: "98028.48" },
    };
    expect(sumAccountGroupDisplayUsd([mixed, { balance: 2000, balanceSide: "Cr" }])).toBeCloseTo(96028.48, 2);
  });

  it("keeps the signed book value for missing rates or unsynchronized wallets", () => {
    for (const fxWallet of [
      { ...wallet, currentUsd: null },
      { ...wallet, synchronized: false },
      { ...wallet, currentUsd: "NaN" },
      { ...wallet, currentUsd: "" },
    ]) {
      expect(sumAccountGroupDisplayUsd([{ ...account, fxWallet }])).toBe(95185.96);
    }
  });

  it("preserves ordinary account signs and valid zero wallet valuations", () => {
    expect(
      sumAccountGroupDisplayUsd([
        { balance: -30, balanceSide: "Dr" },
        { balance: 50, balanceSide: "Cr" },
        { balance: -10, balanceSide: null },
        { ...account, fxWallet: { ...wallet, currentUsd: "0.00" } },
      ])
    ).toBe(-30);
  });
});
