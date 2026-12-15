/**
 * Universal Excel writes each value as the column's type and refuses what it
 * cannot store exactly: unreadable dates and numbers, wrong-typed booleans,
 * formulas that are not trusted objects, and bad worksheet names. An imported
 * report template is ready for review only when every section has a complete
 * style sample of its own width and the omissions were reviewed.
 */
import { describe, expect, it } from "vitest";
import {
  asCell,
  assertSheetName,
  defaultNumFmt,
  safeText,
  sourceRows,
  type UniversalExcelColumn,
  type UniversalExcelGroupedSheet,
  type UniversalExcelWorkbookSpec,
} from "../shared/universal-excel/engineAsCell";
import {
  importReviewReady,
  missingImportSamples,
  templateSectionWidth,
  validateStyleSampleWidth,
} from "../shared/reportBuilder/importReview";
import type {
  TemplateDefinition,
  TemplateSection,
  TemplateWorksheet,
} from "../shared/reportBuilder/templateDefinition";
import type { ImportedStyleSample } from "../shared/reportBuilder/worksheetFormatting";

const col = (type?: string) => ({ key: "c", header: "C", type }) as UniversalExcelColumn;

describe("universal Excel cells", () => {
  it("writes automatic values as numbers, booleans, dates or formula-safe text", () => {
    expect(asCell("", col("auto"))).toBeNull();
    expect(asCell(5, col("auto"))).toBe(5);
    expect(() => asCell(Number.NaN, col("auto"))).toThrow("Invalid numeric value in column c");
    expect(asCell(true, col("auto"))).toBe(true);
    expect(asCell(new Date(2026, 0, 2), col("auto"))).toEqual(new Date(2026, 0, 2));
    expect(() => asCell({}, col("auto"))).toThrow("Unsupported Excel cell value in c");
    expect(asCell("=SUM(A1)", col("auto"))).toBe("'=SUM(A1)");
    expect(asCell("plain", col())).toBe("plain");
    expect(safeText(null)).toBe("");
  });

  it("refuses numbers and dates it cannot store exactly", () => {
    expect(asCell(" 12 ", col("integer"))).toBe(12);
    expect(() => asCell("1.5", col("integer"))).toThrow("Invalid numeric value in column c");
    expect(() => asCell("12abc", col("money"))).toThrow("Column c requires a numeric value");
    expect(() => asCell(Infinity, col("decimal"))).toThrow("Invalid numeric value in column c");
    expect(asCell("0.25", col("percentage"))).toBe(0.25);
    expect(asCell("2026-02-28", col("date"))).toEqual(new Date(2026, 1, 28));
    expect(() => asCell("2026-02-30", col("date"))).toThrow("Invalid date in column c");
    expect(() => asCell("28/02/2026", col("date"))).toThrow("Date column c requires YYYY-MM-DD or Date");
    expect(() => asCell(new Date(Number.NaN), col("date"))).toThrow("Invalid date in column c");
  });

  it("requires real booleans and trusted formula objects with plain results", () => {
    expect(asCell(false, col("boolean"))).toBe(false);
    expect(() => asCell("yes", col("boolean"))).toThrow("Column c requires a boolean");
    expect(asCell({ trustedFormula: "A1+B1" }, col("formula"))).toEqual({ formula: "A1+B1" });
    expect(asCell({ trustedFormula: "A1", result: 3 }, col("formula"))).toEqual({ formula: "A1", result: 3 });
    expect(() => asCell("=A1", col("formula"))).toThrow("requires a trusted formula object");
    expect(() => asCell({ formula: "A1" }, col("formula"))).toThrow("requires a trusted formula object");
    expect(() => asCell({ trustedFormula: 4 }, col("formula"))).toThrow("requires a trusted formula object");
    expect(() => asCell({ trustedFormula: "  " }, col("formula"))).toThrow("requires a trusted formula object");
    expect(() => asCell({ trustedFormula: "A1", result: {} }, col("formula"))).toThrow("Invalid formula result");
    expect(() => asCell({ trustedFormula: "A1", result: Infinity }, col("formula"))).toThrow("Invalid formula result");
  });

  it("names a default number format per column type", () => {
    expect(defaultNumFmt("integer", undefined)).toBe("#,##0");
    expect(defaultNumFmt("decimal", undefined)).toBe("#,##0.###");
    expect(defaultNumFmt("money", undefined)).toBe("#,##0.00");
    expect(defaultNumFmt("percentage", undefined)).toBe("0.00%");
    expect(defaultNumFmt("date", undefined)).toBe("dd/mm/yyyy");
    const isoFormat: string = "yyyy-mm-dd";
    expect(defaultNumFmt("date", isoFormat as UniversalExcelWorkbookSpec["dateFormat"])).toBe("yyyy-mm-dd");
    expect(defaultNumFmt("text", undefined)).toBeUndefined();
  });

  it("refuses empty, long, reserved, quoted or repeated worksheet names", () => {
    const seen = new Set<string>();
    assertSheetName("Sales", seen);
    for (const name of ["", "x".repeat(32), "A/B", "'Quoted", "Quoted'", "SALES"]) {
      expect(() => assertSheetName(name, seen)).toThrow("Invalid or duplicate Excel worksheet name");
    }
  });

  it("lists grouped rows with their group and sheet footers", () => {
    const sheet: UniversalExcelGroupedSheet = {
      kind: "grouped",
      name: "Grouped",
      columns: [],
      groups: [
        { label: "First", rows: [{ a: 1 }], footer: { a: "g" } },
        { label: "Second", rows: [{ a: 2 }] },
      ],
      footer: { a: "total" },
    };
    expect([...sourceRows(sheet)]).toEqual([{ a: 1 }, { a: "g" }, { a: 2 }, { a: "total" }]);
    expect([...sourceRows({ kind: "table", name: "Table", columns: [], rows: [{ a: 3 }] })]).toEqual([{ a: 3 }]);
  });
});

describe("imported report template review", () => {
  const table = { key: "t", kind: "table", columns: [{}, {}], totals: [{}] };
  const financial = { key: "f", kind: "financial", financial: { columns: [{}], grandTotal: true } };
  const label = { key: "l", kind: "label", span: 3 };
  const formula = { key: "x", kind: "formula" };
  const full = { headerRow: 1, detailRows: [2], footerRow: 3 };
  const sheet = (sections: unknown[], samples: unknown[], reviewedOmissions = true) =>
    ({ sections, formatting: { imported: { reviewedOmissions, samples } } }) as TemplateWorksheet;

  it("measures each section's width", () => {
    expect([table, financial, label, formula].map((s) => templateSectionWidth(s as TemplateSection))).toEqual([
      2, 1, 3, 1,
    ]);
    expect(validateStyleSampleWidth({ sourceColumns: [1, 2] } as ImportedStyleSample, 2)).toBe(true);
    expect(validateStyleSampleWidth({ sourceColumn: 512 } as ImportedStyleSample, 2)).toBe(false);
  });

  it("names sections whose sample is missing, too narrow or incomplete", () => {
    const ready = sheet(
      [table, financial, label, formula],
      [
        { sectionKey: "t", sourceColumn: 1, ...full },
        { sectionKey: "f", sourceColumns: [4], ...full },
        { sectionKey: "l", sourceColumn: 1, labelRow: 1 },
        { sectionKey: "x", sourceColumn: 1, labelRow: 2 },
      ]
    );
    expect(missingImportSamples(ready)).toEqual([]);
    expect(importReviewReady({ origin: "imported", worksheets: [ready] } as TemplateDefinition)).toBe(true);

    const gaps = sheet(
      [table, financial, label, { key: "p", kind: "pending" }, formula],
      [
        { sectionKey: "t", sourceColumn: 1, headerRow: 1, detailRows: [2] },
        { sectionKey: "f", sourceColumns: [4, 5], ...full },
        { sectionKey: "l", sourceColumn: 1 },
      ]
    );
    expect(missingImportSamples(gaps)).toEqual(["t", "f", "l", "p", "x"]);
    expect(
      missingImportSamples(sheet([{ ...table, totals: [] }], [{ sectionKey: "t", sourceColumn: 1, headerRow: 1 }]))
    ).toEqual(["t"]);
    expect(missingImportSamples({ sections: [label] } as TemplateWorksheet)).toEqual(["l"]);
  });

  it("is ready only for a reviewed imported template with sections on every sheet", () => {
    const ok = sheet([label], [{ sectionKey: "l", sourceColumn: 1, labelRow: 1 }]);
    const noSheets: TemplateWorksheet[] = [];
    expect(importReviewReady({ origin: "blank", worksheets: [ok] } as TemplateDefinition)).toBe(false);
    expect(importReviewReady({ origin: "imported", worksheets: noSheets } as TemplateDefinition)).toBe(false);
    expect(importReviewReady({ origin: "imported", worksheets: [sheet([], [])] } as TemplateDefinition)).toBe(false);
    expect(
      importReviewReady({
        origin: "imported",
        worksheets: [sheet([label], [{ sectionKey: "l", sourceColumn: 1, labelRow: 1 }], false)],
      } as TemplateDefinition)
    ).toBe(false);
  });
});
