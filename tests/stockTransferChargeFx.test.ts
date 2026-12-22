import { expect, it } from "vitest";
import { previewTransferCharges } from "../client/src/pages/stock-transfer-order/stockTransferCharges";

const row = { id: "charge", description: "Transport", debitAccountId: "1", creditAccountId: "2" };

it("converts and rounds each charge before setting the cost per bale", () => {
  expect(
    previewTransferCharges(
      [
        { ...row, currency: "EUR", amount: "10.005", fxRateToUsd: "1.100" },
        { ...row, currency: "USD", amount: "1.005", fxRateToUsd: "2" },
      ],
      4
    )
  ).toEqual({ totalUsd: 12.02, perBale: 3.005 });
});

it("does not convert unsupported currencies or missing FX as if they were dollars", () => {
  expect(previewTransferCharges([{ ...row, currency: "EUR", amount: "10", fxRateToUsd: "" }], 1).totalUsd).toBeNull();
  expect(previewTransferCharges([{ ...row, currency: "XYZ", amount: "10", fxRateToUsd: "1" }], 1).totalUsd).toBeNull();
});
