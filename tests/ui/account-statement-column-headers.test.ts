import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders } from "@shared/loadedColumnHeaders";
import { accountStatementColumns } from "@/pages/accounts/accountStatementColumnHeaders";
import type { AccountStatementRow } from "@/pages/accounts/AccountTransactionRowsModel";

function row(id: number, date: string, type: string, description: string, balance: number): AccountStatementRow {
  return {
    entryId: id,
    voucherId: id,
    voucherNumber: String(id),
    voucherType: type,
    voucherDate: date,
    voucherDescription: description,
    narration: description,
    debitAmount: "0",
    creditAmount: "0",
    totalDebit: 0,
    totalCredit: 0,
    runningBalance: balance,
  };
}

describe("account statement column headers", () => {
  it("matches an off-chunk customer row without changing its precomputed running balance", () => {
    const rows = Array.from({ length: 513 }, (_, index) =>
      row(index + 1, "2026-12-05", index === 512 ? "Receipt" : "Payment", `Line ${index + 1}`, index + 10)
    );
    const filtered = applyLoadedColumnHeaders(
      rows,
      { filters: { type: { mode: "include", values: ["Receipt"] } } },
      accountStatementColumns.values,
      accountStatementColumns.kinds
    );
    expect(filtered).toHaveLength(1);
    expect(filtered[0]).toMatchObject({ entryId: 513, runningBalance: 522 });
  });

  it("supports literal particulars and calendar-date conditions", () => {
    const rows = [row(1, "2026-12-04", "Payment", "A_100%", 10), row(2, "2026-12-05", "Receipt", "A 100", 20)];
    const filtered = applyLoadedColumnHeaders(
      rows,
      {
        filters: {},
        conditions: {
          particulars: { operator: "contains", value: "_100%" },
          date: { operator: "equals", value: "2026-12-04" },
        },
      },
      accountStatementColumns.values,
      accountStatementColumns.kinds
    );
    expect(filtered.map((item) => item.entryId)).toEqual([1]);
  });
});
