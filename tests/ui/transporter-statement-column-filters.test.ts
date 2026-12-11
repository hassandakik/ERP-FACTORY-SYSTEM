import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "@shared/loadedColumnHeaders";
import { statementKinds, statementValues } from "@/pages/transporterstatement/statementHeaders";
import type { StatementRow } from "@/pages/transporterstatement/types";

function row(id: number, over: Partial<StatementRow> = {}): StatementRow {
  return {
    id,
    voucherId: id,
    voucherNumber: "V-" + id,
    voucherType: "journal",
    date: "2026-12-02",
    description: "",
    narration: "",
    debit: null,
    credit: "15.25",
    runningBalance: String(100 + 15.25 * id),
    numberPlate: null,
    offloadDate: null,
    dateToBePaid: null,
    hasManualDueDate: false,
    containerNumber: null,
    status: "unpaid",
    paidAmount: null,
    ...over,
  };
}
describe("Transporter Statement column projection", () => {
  it("finds a late posted row and retains its exact server running balance", () => {
    const source = Array.from({ length: 560 }, (_, i) =>
      i === 559 ? row(i + 1, { containerNumber: "CTR-560", runningBalance: "-850.40" }) : row(i + 1)
    );
    const match = applyLoadedColumnHeaders(
      source,
      { filters: {}, conditions: { plate: { operator: "contains", value: "560" } } },
      statementValues,
      statementKinds
    );
    expect(match).toEqual([source[559]]);
    expect(match[0].runningBalance).toBe("-850.40");
    expect(source).toHaveLength(560);
  });
  it("uses displayed fallbacks, keeps blank debit distinct from real zero balances", () => {
    const source = [
      row(1, { debit: "0.00", runningBalance: "0.00", description: "", narration: "Narration" }),
      row(2, { debit: "10.50", dateToBePaid: "2026-12-15", status: "partial" }),
    ];
    expect(loadedColumnFacet(source, { filters: {} }, statementValues, "debit", statementKinds)).toEqual([
      "10.5",
      null,
    ]);
    expect(statementValues.balance(source[0])).toBe("0");
    expect(statementValues.description(source[0])).toBe("Narration");
    expect(statementValues.description(source[1])).toBe("V-2");
    expect(statementValues.status(source[1])).toBe("Partial");
  });
  it("retains calendar dates and sorts real numeric values, including negative balances", () => {
    const source = [
      row(1, { runningBalance: "10", dateToBePaid: "2026-12-31" }),
      row(2, { runningBalance: "-2", dateToBePaid: "2027-01-01" }),
      row(3, { runningBalance: "-10", dateToBePaid: "2026-02-30" }),
    ];
    expect(loadedColumnFacet(source, { filters: {} }, statementValues, "due", statementKinds)).toEqual([
      "2026-12-31",
      "2027-01-01",
      null,
    ]);
    expect(
      applyLoadedColumnHeaders(
        source,
        { filters: {}, sort: { field: "balance", direction: "asc" } },
        statementValues,
        statementKinds
      ).map((r) => r.id)
    ).toEqual([3, 2, 1]);
  });
});
