import { expect, it } from "vitest";
import { buildMigrationVoucherPlan } from "../server/routes/admin/accountMigrationBalancePlan";
import { clearingEntry, destinationEntries } from "../server/services/admin/migrationVoucherPlan";
import { planParentEntries } from "../server/routes/containers/accounting/syncVoucherPlan";

it("retains the original FX evidence and offsets only the moved balance", () => {
  const row = {
    id: 1,
    voucherId: 42,
    ledgerAccountId: 10,
    debitAmount: "12.50",
    creditAmount: "0",
    transactionCurrency: "EUR",
    transactionDebitAmount: "10",
    baseDebitAmount: "12.500000",
    historicalExchangeRate: "1.2500000000",
    narration: "Invoice",
  };
  const other = { id: 2, voucherId: 42, ledgerAccountId: 11, debitAmount: "0", creditAmount: "12.50" };
  const plan = buildMigrationVoucherPlan(42, [row, other], new Set([10]));
  expect(destinationEntries(plan, 62, "V42")).toEqual([
    expect.objectContaining({
      voucherId: 62,
      ledgerAccountId: 10,
      transactionCurrency: "EUR",
      transactionDebitAmount: "10",
      baseDebitAmount: "12.500000",
      historicalExchangeRate: "1.2500000000",
      narration: "Moved from V42 - Invoice",
    }),
  ]);
  expect(clearingEntry(plan, 62, 20, "V42")).toMatchObject({
    voucherId: 62,
    ledgerAccountId: 20,
    creditAmount: "12.50",
    baseCreditAmount: "12.500000",
  });
  expect(clearingEntry(buildMigrationVoucherPlan(42, [row, other], new Set([10, 11])), 62, 20, "V42")).toBeNull();
});

it("retains one parent credit and ignores stale freight debits when finding purchases", () => {
  const credit = { id: 1, ledgerAccountId: 21, debitAmount: "0", creditAmount: "100" };
  const goods = { id: 2, ledgerAccountId: 22, debitAmount: "90", creditAmount: "0" };
  const freight = { ...goods, id: 3, ledgerAccountId: 23, debitAmount: "10" };
  const duplicate = { ...credit, id: 4 };
  expect(planParentEntries([freight, credit, duplicate, goods], 21, 23)).toEqual({
    parentCreditEntryId: 1,
    purchasesAcctId: 22,
    toDeleteIds: [3, 4, 2],
  });
});
