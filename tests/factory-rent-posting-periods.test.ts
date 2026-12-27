import { describe, expect, it } from "vitest";
import { factoryRentPostingPeriods } from "../server/services/rental/shared/factoryRentPostingPeriods";

describe("Factory rent posting periods", () => {
  it("keeps overdue calendar months separate and preserves the current run date", () => {
    const may = { id: 1, year: 2026, month: 5 };
    const june = { id: 2, year: 2026, month: 6 };
    const june2 = { id: 3, year: 2026, month: 6 };
    expect(factoryRentPostingPeriods([june, may, june2], "FACTORY", "2026-06-03")).toEqual([
      { rows: [may], voucherDate: "2026-05-31" },
      { rows: [june, june2], voucherDate: "2026-06-03" },
    ]);
  });
  it("handles February, year boundaries, and leap years", () => {
    expect(
      factoryRentPostingPeriods(
        [
          { year: 2024, month: 2 },
          { year: 2024, month: 12 },
        ],
        "FACTORY",
        "2025-01-04"
      ).map((g) => g.voucherDate)
    ).toEqual(["2024-02-29", "2024-12-31"]);
  });
  it("does not change ERP or Properties behavior", () => {
    const rows = [
      { year: 2026, month: 5 },
      { year: 2026, month: 6 },
    ];
    for (const module of ["ERP", "PROPERTIES"]) {
      expect(factoryRentPostingPeriods(rows, module, "2026-06-03")).toEqual([{ rows, voucherDate: "2026-06-03" }]);
    }
  });
  it("rejects future or invalid Factory months and ignores an empty batch", () => {
    expect(factoryRentPostingPeriods([], "FACTORY", "2026-06-03")).toEqual([]);
    expect(() => factoryRentPostingPeriods([{ year: 2026, month: 7 }], "FACTORY", "2026-06-03")).toThrow(
      "RENTAL_FUTURE_POSTING_PERIOD"
    );
    expect(() => factoryRentPostingPeriods([{ year: 2026, month: 13 }], "FACTORY", "2026-06-03")).toThrow(
      "RENTAL_INVALID_POSTING_PERIOD"
    );
  });
});
