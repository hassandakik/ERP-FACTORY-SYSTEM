import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders } from "@shared/loadedColumnHeaders";
import { ledgerMonthlyColumns, type LedgerMonthlyFilterRow } from "@/pages/accounts/ledgerMonthlyColumnHeaders";

const months: LedgerMonthlyFilterRow[] = [
  { month: 1, monthName: "January", debit: 100, credit: 0, closingBalance: -100 },
  { month: 2, monthName: "February", debit: 0, credit: 40, closingBalance: -60 },
  { month: 3, monthName: "March", debit: 20, credit: 20, closingBalance: -60 },
];

describe("ledger monthly column headers", () => {
  it("filters displayed months without recalculating posted closing balances", () => {
    const result = applyLoadedColumnHeaders(
      months,
      { filters: {}, conditions: { net: { operator: "lte", value: "-1" } } },
      ledgerMonthlyColumns.values,
      ledgerMonthlyColumns.kinds
    );

    expect(result.map((row) => row.monthName)).toEqual(["February"]);
    expect(result[0]?.closingBalance).toBe(-60);
  });

  it("treats undisplayed zero debit and credit cells as blanks", () => {
    const result = applyLoadedColumnHeaders(
      months,
      { filters: { debit: { mode: "include", values: [null] } } },
      ledgerMonthlyColumns.values,
      ledgerMonthlyColumns.kinds
    );
    expect(result.map((row) => row.monthName)).toEqual(["February"]);
  });
});
