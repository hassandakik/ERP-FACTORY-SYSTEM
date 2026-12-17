import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { baselineComparisonSchema } from "../shared/reportBuilder/baselineCommands";
import { templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import { importReviewReady, validateStyleSampleWidth } from "../shared/reportBuilder/importReview";
import { worksheetFormattingSchema } from "../shared/reportBuilder/worksheetFormatting";
import { applyEditorCommand } from "../client/src/components/report-builder/editorModel";
import { readBaselineCells, baselineCell } from "../server/services/reportBuilder/baseline-comparison/baselineWorkbook";
import { compareBaselineWorkbooks } from "../server/services/reportBuilder/baseline-comparison/baselineMath";
import { planReportWorksheets } from "../server/services/reportBuilder/report-generation/worksheetPlanner";
import { renderFormattedWorkbook } from "../server/services/reportBuilder/automation-grant/formattedWorkbook";
import { decodeBaselineEnvelope } from "../server/routes/report-builder/reportBaselineEnvelope";
import { defined } from "@shared/defined";
const runId = "00000000-0000-4000-8000-000000000001";
const pair = {
  key: "total",
  original: { sheet: "Summary", address: "A2" },
  generated: { sheet: "Summary", address: "A2" },
  unit: { kind: "currency", code: "USD" },
  tolerance: "0",
};
const command = baselineComparisonSchema.parse({
  runId,
  reportingDate: "2026-11-24",
  timezone: "Asia/Beirut",
  confirmSameScopeAndBasis: true,
  checks: [pair],
});
const blank = templateDefinitionSchema.parse({
  version: 1,
  origin: "blank",
  importReview: "not-required",
  bindings: [],
  worksheets: [
    {
      key: "sheet",
      name: "Summary",
      sections: [
        { key: "title", kind: "label", text: "Synthetic", anchor: { row: 1, column: 1 } },
        {
          key: "amount",
          kind: "formula",
          anchor: { row: 2, column: 1 },
          formula: {
            unit: { kind: "currency", code: "USD" },
            instructions: [{ key: "x", op: "constant", value: "12.50", unit: { kind: "currency", code: "USD" } }],
            result: "x",
          },
        },
      ],
    },
  ],
});
const imported = templateDefinitionSchema.parse({ ...blank, origin: "imported", importReview: "pending" });
async function makeWorkbook() {
  return (await renderFormattedWorkbook(planReportWorksheets(blank, null))).bytes;
}
async function edit(bytes: Buffer, path: string, fn: (xml: string) => string) {
  const zip = await JSZip.loadAsync(bytes);
  const original = await defined(zip.file(path), "zip.file(path)").async("string");
  const changed = fn(original);
  expect(changed).not.toBe(original);
  zip.file(path, changed);
  return zip.generateAsync({ type: "nodebuffer" });
}
const sheet = "xl/worksheets/sheet1.xml";
describe("original workbook review and reconciliation", () => {
  it("requires explicit same-scope acknowledgement, unique pairs and bounded tolerances", () => {
    expect(baselineComparisonSchema.safeParse({ ...command, confirmSameScopeAndBasis: false }).success).toBe(false);
    expect(baselineComparisonSchema.safeParse({ ...command, checks: [pair, { ...pair, key: "second" }] }).success).toBe(
      false
    );
    expect(baselineComparisonSchema.safeParse({ ...command, checks: [{ ...pair, tolerance: "0.02" }] }).success).toBe(
      false
    );
    expect(baselineComparisonSchema.safeParse({ ...command, companyId: 1 }).success).toBe(false);
  });
  it("compares exact numeric cache values and never executes formulas", async () => {
    const generated = await makeWorkbook(),
      original = await edit(generated, sheet, (xml) => xml.replace("<v>12.5</v>", "<f>999+999</f><v>12.5</v>"));
    const result = compareBaselineWorkbooks(command, original, generated);
    expect(result.counts).toEqual({ match: 1, difference: 0, unavailable: 0 });
    expect(result.checks[0]).toMatchObject({
      originalWasFormula: true,
      originalValue: "12.5",
      generatedValue: "12.5",
      difference: "0",
    });
  });
  it("reports difference and explicit tolerance without rounding away discrepancies", async () => {
    const generated = await makeWorkbook(),
      original = await edit(generated, sheet, (xml) => xml.replace("<v>12.5</v>", "<v>12.51</v>"));
    expect(compareBaselineWorkbooks(command, original, generated).counts.difference).toBe(1);
    const tolerant = baselineComparisonSchema.parse({ ...command, checks: [{ ...pair, tolerance: "0.01" }] });
    expect(compareBaselineWorkbooks(tolerant, original, generated).counts.match).toBe(1);
  });
  it("distinguishes missing formula cache from zero and cached error", async () => {
    const generated = await makeWorkbook(),
      missing = await edit(generated, sheet, (x) => x.replace("<v>12.5</v>", "<f>1+1</f>"));
    expect(compareBaselineWorkbooks(command, missing, generated).checks[0]).toMatchObject({
      state: "unavailable",
      originalState: "missing-formula-cache",
      originalValue: null,
    });
    const error = await edit(generated, sheet, (x) =>
      x.replace(/(<c r="A2"[^>]*)(>)/, '$1 t="e"$2').replace("<v>12.5</v>", "<f>1/0</f><v>#DIV/0!</v>")
    );
    expect(compareBaselineWorkbooks(command, error, generated).checks[0].originalState).toBe("error");
  });
  it("excludes hidden sheets and hidden rows from comparisons", async () => {
    const generated = await makeWorkbook(),
      hiddenSheet = await edit(generated, "xl/workbook.xml", (x) =>
        x.replace('<sheet name="Summary"', '<sheet state="hidden" name="Summary"')
      );
    expect(baselineCell(readBaselineCells(hiddenSheet, [pair.original]), pair.original).state).toBe("hidden");
    const hiddenRow = await edit(generated, sheet, (x) => x.replace('<row r="2"', '<row r="2" hidden="1"'));
    expect(compareBaselineWorkbooks(command, hiddenRow, generated).checks[0].originalState).toBe("hidden");
  });
  it("does not approve formula-containing generated cells or arbitrary text as numeric", async () => {
    const generated = await makeWorkbook(),
      active = await edit(generated, sheet, (x) => x.replace("<v>12.5</v>", "<f>1+1</f><v>12.5</v>"));
    expect(compareBaselineWorkbooks(command, generated, active).counts.unavailable).toBe(1);
    const text = { sheet: "Summary", address: "A1" };
    expect(baselineCell(readBaselineCells(generated, [text]), text).state).toBe("non-numeric");
  });
  it("strictly decodes bounded binary upload metadata without accepting extra fields", async () => {
    const file = await makeWorkbook(),
      metadata = Buffer.from(JSON.stringify(command)),
      header = Buffer.alloc(4);
    header.writeUInt32BE(metadata.length);
    const body = Buffer.concat([header, metadata, file]),
      result = decodeBaselineEnvelope(body);
    expect(result.command).toEqual(command);
    expect(result.bytes.equals(file)).toBe(true);
    expect(() => decodeBaselineEnvelope(Buffer.alloc(4))).toThrow();
    const corrupt = Buffer.from(body);
    corrupt.writeUInt32BE(0);
    expect(() => decodeBaselineEnvelope(corrupt)).toThrow();
  });
  it("requires every visible section to have reviewed style samples before completing review", () => {
    expect(importReviewReady(imported)).toBe(false);
    expect(() => applyEditorCommand(imported, { kind: "complete-import-review" })).toThrow();
    const formatting = worksheetFormattingSchema.parse({
      imported: {
        sourceSheet: "Summary",
        reviewedOmissions: true,
        samples: [
          { sectionKey: "title", sourceColumn: 1, labelRow: 1 },
          { sectionKey: "amount", sourceColumn: 1, labelRow: 2, flattenSourceMerges: true },
        ],
      },
    });
    const mapped = applyEditorCommand(imported, { kind: "set-formatting", sheetKey: "sheet", formatting });
    expect(importReviewReady(mapped)).toBe(true);
    const reviewed = applyEditorCommand(mapped, { kind: "complete-import-review" });
    expect(reviewed.importReview).toBe("reviewed");
    expect(
      applyEditorCommand(reviewed, { kind: "rename-sheet", sheetKey: "sheet", name: "Revised" }).importReview
    ).toBe("pending");
  });
  it("supports explicit noncontiguous style columns but requires exact output width", () => {
    const sample = defined(
      worksheetFormattingSchema.parse({
        imported: {
          sourceSheet: "Summary",
          reviewedOmissions: true,
          samples: [
            {
              sectionKey: "title",
              sourceColumn: 512,
              sourceColumns: [2, 8, 5],
              labelRow: 1,
              flattenSourceMerges: true,
            },
          ],
        },
      }).imported,
      "worksheetFormattingSchema.par..."
    ).samples[0];
    expect(validateStyleSampleWidth(sample, 3)).toBe(true);
    expect(validateStyleSampleWidth(sample, 2)).toBe(false);
  });
});
