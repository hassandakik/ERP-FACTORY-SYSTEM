/**
 * Configuration guards and array sources of dynamic Excel column families
 * (shared/universal-excel/columns.ts). A malformed family must fail when the
 * export is built, never produce a workbook with shifted or guessed columns.
 */
import { describe, expect, it } from "vitest";
import {
  buildUniversalExcelDimensionColumns,
  composeUniversalExcelColumns,
  type UniversalExcelColumnFamily,
} from "../shared/universal-excel/columns";

const family = (overrides: Partial<UniversalExcelColumnFamily> = {}): UniversalExcelColumnFamily => ({
  namespace: "month_count",
  sourceKey: "counts",
  type: "integer",
  dimensions: [
    { id: "2026-02", label: "Feb" },
    { id: "2026-01", label: "Jan" },
  ],
  ...overrides,
});

describe("buildUniversalExcelDimensionColumns guards", () => {
  it.each([
    ["an invalid namespace", { namespace: "1month" }, /namespace or source key/],
    ["a blank source key", { sourceKey: "  " }, /namespace or source key/],
    ["a zero width", { width: 0 }, /column width/],
    ["an infinite width", { width: Number.POSITIVE_INFINITY }, /column width/],
    ["a blank label", { dimensions: [{ id: "a", label: " " }] }, /dimension id or label/],
    ["a blank id", { dimensions: [{ id: " ", label: "A" }] }, /dimension id or label/],
    ["a control character", { dimensions: [{ id: "a\u0001", label: "A" }] }, /dimension id or label/],
    ["a negative array index", { dimensions: [{ id: "a", label: "A", index: -1 }] }, /source array index/],
    ["a fractional array index", { dimensions: [{ id: "a", label: "A", index: 0.5 }] }, /source array index/],
    [
      "a month outside the period format",
      { order: "period", dimensions: [{ id: "2026-13", label: "M" }] },
      /month period/,
    ],
    ["a blank fallback key", { missing: { mode: "fallback", key: " " } }, /fallback key/],
  ] as const)("refuses %s", (_label, overrides, message) => {
    expect(() => buildUniversalExcelDimensionColumns(family(overrides))).toThrow(message);
  });

  it("sorts month periods chronologically", () => {
    const columns = buildUniversalExcelDimensionColumns(family({ order: "period" }));
    expect(columns.map((column) => column.header)).toEqual(["Jan", "Feb"]);
  });
});

describe("array-backed families", () => {
  it("reads each dimension at its declared array index and leaves missing arrays blank", () => {
    const columns = buildUniversalExcelDimensionColumns(
      family({
        sourceFormat: "array",
        dimensions: [
          { id: "2026-02", label: "Feb", index: 1 },
          { id: "2026-01", label: "Jan", index: 0 },
        ],
      })
    );
    expect(columns.map((column) => column.value?.({ counts: [5, 7] }))).toEqual([7, 5]);
    expect(columns.map((column) => column.value?.({ counts: null }))).toEqual([null, null]);
    expect(columns.map((column) => column.value?.({}))).toEqual([null, null]);
  });

  it("refuses a non-array source for an array family", () => {
    const [column] = buildUniversalExcelDimensionColumns(family({ sourceFormat: "array" }));
    expect(() => column.value?.({ counts: { "2026-02": 1 } })).toThrow(/Expected Excel column array at counts/);
  });

  it("raises an error for a missing value when the policy demands it", () => {
    const [column] = buildUniversalExcelDimensionColumns(family({ missing: { mode: "error" } }));
    expect(column.value?.({ counts: { "2026-02": 3 } })).toBe(3);
    expect(() => column.value?.({ counts: {} })).toThrow("Missing dynamic Excel value for month_count: 2026-02");
  });
});

describe("composeUniversalExcelColumns guards", () => {
  it("refuses an insertion anchored both before and after a column", () => {
    const base = [{ key: "name", header: "Name" }];
    const [month] = buildUniversalExcelDimensionColumns(family());
    expect(() => composeUniversalExcelColumns(base, [{ before: "name", after: "name", columns: [month] }])).toThrow(
      "Cannot specify both before and after"
    );
  });
});
