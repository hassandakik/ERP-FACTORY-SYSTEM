import { describe, expect, it } from "vitest";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "@shared/loadedColumnHeaders";
import { factoryDaybookColumns } from "@/pages/factory/daybook/factoryDaybookColumnHeaders";
import { groupCondensedDaybookRows } from "@/pages/factory/daybook/factoryDaybookEntryFilters";
import type { DaybookEntry } from "@/pages/factory/daybook/types";

function entry(id: number, date: string, txType: string, amount = "1.00"): DaybookEntry {
  return {
    id,
    companyId: 7,
    txDate: date,
    txType,
    referenceId: id,
    referenceTable: "fixture",
    description: `Entry ${id}`,
    metaJson: null,
    currencyCode: "USD",
    amountCurrency: amount,
    fxRateToUsd: "1",
    amountUsd: amount,
    createdAt: `${date}T12:00:00Z`,
    createdBy: 4,
  };
}

describe("Factory Daybook loaded column headers", () => {
  it("finds an off-page date/type match before grouping and preserves its total", () => {
    const rows = Array.from({ length: 513 }, (_, index) =>
      entry(index + 1, index === 512 ? "2026-12-05" : "2026-12-04", index === 512 ? "PAYMENT" : "RECEIPT", "2.50")
    );
    const query = {
      filters: {
        date: { mode: "include" as const, values: ["2026-12-05"] },
        type: { mode: "include" as const, values: ["Payment"] },
      },
    };

    const filtered = applyLoadedColumnHeaders(rows, query, factoryDaybookColumns.values, factoryDaybookColumns.kinds);
    expect(filtered.map((row) => row.id)).toEqual([513]);
    expect(groupCondensedDaybookRows(filtered)).toMatchObject([
      { date: "2026-12-05", txType: "PAYMENT", count: 1, totalAmountCurrency: 2.5 },
    ]);
  });

  it("builds each facet after the other field while ignoring its own rule", () => {
    const rows = [entry(1, "2026-12-04", "PAYMENT"), entry(2, "2026-12-05", "RECEIPT")];
    const query = {
      filters: {
        date: { mode: "include" as const, values: ["2026-12-04"] },
        type: { mode: "include" as const, values: ["Receipt"] },
      },
    };

    expect(loadedColumnFacet(rows, query, factoryDaybookColumns.values, "date", factoryDaybookColumns.kinds)).toEqual([
      "2026-12-05",
    ]);
    expect(loadedColumnFacet(rows, query, factoryDaybookColumns.values, "type", factoryDaybookColumns.kinds)).toEqual([
      "Payment",
    ]);
  });

  it("keeps a selected column sort when rows become condensed groups", () => {
    const rows = [entry(1, "2026-12-05", "RECEIPT"), entry(2, "2026-12-04", "PAYMENT")];
    const sorted = applyLoadedColumnHeaders(
      rows,
      { filters: {}, sort: { field: "date", direction: "asc" } },
      factoryDaybookColumns.values,
      factoryDaybookColumns.kinds
    );

    expect(groupCondensedDaybookRows(sorted, true).map((row) => row.date)).toEqual(["2026-12-04", "2026-12-05"]);
  });
});
