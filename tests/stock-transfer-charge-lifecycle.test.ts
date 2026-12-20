import { expect, it } from "vitest";
import { buildChargeCorrectionLines } from "../server/services/inventory/stockTransferChargeLifecycleState";

const row = (creditAccountId: number, amountUsd: string) => ({
  debitAccountId: 1,
  creditAccountId,
  description: "Freight",
  amountUsd,
  currency: "USD",
  amount: amountUsd,
  fxRateToUsd: "1",
});

it("moves only the value delta and shifts the original creditor balance", () => {
  expect(buildChargeCorrectionLines([row(10, "7.00")], [row(20, "4.50")])).toEqual([
    { ledgerAccountId: 1, credit: "2.50", narration: "Stock transfer charge correction" },
    { ledgerAccountId: 10, debit: "7.00", narration: "Stock transfer charge correction" },
    { ledgerAccountId: 20, credit: "4.50", narration: "Stock transfer charge correction" },
  ]);
});

it("does not invent cash, a new expense, or a zero-value journal when only narration changes", () => {
  expect(buildChargeCorrectionLines([row(10, "7.00")], [{ ...row(10, "7.00"), description: "Revised" }])).toEqual([]);
  expect(buildChargeCorrectionLines([row(10, "7.00")], [])).toEqual([
    { ledgerAccountId: 1, credit: "7.00", narration: "Stock transfer charge correction" },
    { ledgerAccountId: 10, debit: "7.00", narration: "Stock transfer charge correction" },
  ]);
});
