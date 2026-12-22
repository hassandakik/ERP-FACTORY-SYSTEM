import { describe, expect, it } from "vitest";
import { normalizeStockTransferCharges } from "../server/services/inventory/stockTransferChargePosting";

const charge = {
  description: "Freight",
  debitAccountId: 1,
  creditAccountId: 2,
  amount: "1500.00",
  currency: "USD",
  fxRateToUsd: "1",
};

describe("charged transfer accounting input", () => {
  it("normalizes historical FX and retains the cleared USD amount", () => {
    expect(normalizeStockTransferCharges([charge])).toMatchObject([{ amount: "1500", amountUsd: "1500.00" }]);
    expect(
      normalizeStockTransferCharges([{ ...charge, amount: "10000", currency: "XOF", fxRateToUsd: "0.00165" }])
    ).toMatchObject([{ amount: "10000", currency: "CFA", fxRateToUsd: "0.00165", amountUsd: "16.50" }]);
  });

  it("refuses a missing rate, same account or nonpositive charge", () => {
    expect(() => normalizeStockTransferCharges([{ ...charge, currency: "CDF", fxRateToUsd: "" }])).toThrow();
    expect(() => normalizeStockTransferCharges([{ ...charge, debitAccountId: 2 }])).toThrow();
    expect(() => normalizeStockTransferCharges([{ ...charge, amount: "-1" }])).toThrow();
  });
});
