import { describe, expect, it } from "vitest";
import { windowTransporterStatement } from "../server/routes/transporter-statement/transporterStatementPeriod";

const rows = [
  { id: 1, date: "2026-11-10", runningBalance: "500.00" },
  { id: 2, date: "2026-12-10", runningBalance: "900.00" },
];
describe("Transporter Statement dates and carry-forward balances", () => {
  it.each([
    ["2026-10-01", "2026-10-31", "100.00"],
    ["2026-11-11", "2026-12-09", "500.00"],
    ["2026-12-11", "2026-12-31", "900.00"],
  ])("uses the actual carry-forward when %s through %s has no entries", (dateFrom, dateTo, balance) => {
    expect(windowTransporterStatement(rows, "100.00", { dateFrom, dateTo })).toEqual({
      filteredRows: [],
      filteredOpeningBalance: balance,
      closingBalance: balance,
    });
  });

  it("preserves a signed opening balance even without vouchers", () => {
    expect(windowTransporterStatement([], "-100.25", { dateTo: "2026-10-31" })).toEqual({
      filteredRows: [],
      filteredOpeningBalance: "-100.25",
      closingBalance: "-100.25",
    });
  });

  it("retains original entries and running balances on inclusive boundary dates", () => {
    expect(windowTransporterStatement(rows, "100.00", { dateFrom: "2026-12-10", dateTo: "2026-12-10" })).toEqual({
      filteredRows: [rows[1]],
      filteredOpeningBalance: "500.00",
      closingBalance: "900.00",
    });
    expect(windowTransporterStatement(rows, "100.00", { dateTo: "2026-11-10" })).toEqual({
      filteredRows: [rows[0]],
      filteredOpeningBalance: "100.00",
      closingBalance: "500.00",
    });
  });

  it("carries a completed same-day sequence to the next day and handles open-ended periods", () => {
    const repeated = [{ id: 3, date: "2026-11-10", runningBalance: "550.50" }];
    expect(windowTransporterStatement([rows[0], ...repeated, rows[1]], "100.00", { dateFrom: "2026-11-11" })).toEqual({
      filteredRows: [rows[1]],
      filteredOpeningBalance: "550.50",
      closingBalance: "900.00",
    });
    expect(windowTransporterStatement(rows, "100.00", {})).toEqual({
      filteredRows: rows,
      filteredOpeningBalance: "100.00",
      closingBalance: "900.00",
    });
  });
});
