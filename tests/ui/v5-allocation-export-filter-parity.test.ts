import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Source-level regression guard: the V5 workbook loads all server pages, then
// must apply the same UI-only category and text filters as the visible grid.
// Full browser/Excel verification remains a separate release gate.
const source = readFileSync(
  resolve(process.cwd(), "client/src/pages/factory/factorystockallocationv5/useFactoryStockAllocationV5Model.tsx"),
  "utf8"
);

describe("Factory V5 allocation Excel filter parity", () => {
  const exportBody =
    source.split("async function handleExportExcel() {")[1]?.split("/* ── Category multi-select helpers")[0] ?? "";

  it("loads the complete server-filtered allocation before building a workbook", () => {
    expect(exportBody).toContain("fetchAllV5AllocationData(exportParams)");
  });

  it("applies category, search, and negative-only UI filters to exported rows", () => {
    expect(exportBody).toContain('hs.categoryFilter.includes(row.categoryName ?? "")');
    expect(exportBody).toContain("searchAny(hs.searchQuery, row.productName, row.articleCode)");
    expect(exportBody).toContain("row.freeToPromise < 0");
    expect(exportBody).toContain("hs.exportIncludePositive");
    expect(exportBody).toContain("hs.exportIncludeNegative");
    expect(exportBody).toContain("hs.exportIncludeZero");
  });

  it("records selected category and negative-only mode in workbook metadata", () => {
    expect(exportBody).toContain('label: "Categories"');
    expect(exportBody).toContain('label: "Negative only"');
  });
});
