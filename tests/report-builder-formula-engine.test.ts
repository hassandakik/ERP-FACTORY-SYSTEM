import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  compileTemplateSnapshot,
  templateDefinitionSchema,
  type TemplateDefinition,
} from "../shared/reportBuilder/templateDefinition";
import {
  reportFormulaSchema,
  type ReportFormula,
  type FormulaInstruction,
  type FormulaUnit,
} from "../shared/reportBuilder/formulaDefinition";
import type { ReportSourceResult, ReportSourceRow } from "../shared/reportBuilder/dataSources";
import type { ReportSnapshot, ReportSnapshotMetadata } from "../shared/reportBuilder/snapshot";
import { planReportWorksheets } from "../server/services/reportBuilder/report-generation/worksheetPlanner";
import { renderFormattedWorkbook } from "../server/services/reportBuilder/automation-grant/formattedWorkbook";
import { renderPlannedWorkbook } from "../server/services/reportBuilder/automation-grant/worksheetRenderer";
import {
  describeDataset,
  normalizeSourceRequest,
  sha256,
} from "../server/services/reportBuilder/automation-grant/snapshotProvenance";
import {
  applyArithmetic,
  boundedAmount,
  checked,
} from "../server/services/reportBuilder/report-generation/formulaArithmetic";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { defined } from "@shared/defined";

const usd = { kind: "currency", code: "USD" } as const;
const eur = { kind: "currency", code: "EUR" } as const;
const scalar = { kind: "scalar" } as const;
const records = { kind: "quantity", label: "records" } as const;
const constant = (key: string, value: string, unit: FormulaUnit = usd): FormulaInstruction => ({
  key,
  op: "constant",
  value,
  unit,
});
const formula = (instructions: FormulaInstruction[], result: string, unit: FormulaUnit = usd): ReportFormula =>
  reportFormulaSchema.parse({ unit, instructions, result });
const total: FormulaInstruction = {
  key: "total",
  op: "total",
  sheetKey: "detail",
  sectionKey: "table",
  field: "amount",
};
const ref = (key: string, sectionKey: string): FormulaInstruction => ({
  key,
  op: "formula",
  sheetKey: "analysis",
  sectionKey,
});
const columns = [
  { key: "companyId", type: "integer", nullable: false },
  { key: "recordId", type: "integer", nullable: false },
  { key: "name", type: "text", nullable: false },
  { key: "amount", type: "decimal", nullable: false },
  { key: "currency", type: "text", nullable: false },
] as const;
const row = (recordId: number, amount: string, companyId = 1, currency = "USD"): ReportSourceRow => ({
  companyId,
  recordId,
  name: "Synthetic",
  amount,
  currency,
});

function definition(extra: { key: string; formula: ReportFormula }[] = []) {
  return templateDefinitionSchema.parse({
    version: 1,
    origin: "blank",
    importReview: "not-required",
    bindings: [{ key: "source", source: "factory-containers", companyIds: [1, 2], period: { mode: "current" } }],
    worksheets: [
      {
        key: "analysis",
        name: "Analysis",
        sections: [
          {
            key: "difference",
            kind: "formula",
            anchor: { row: 1, column: 1 },
            formula: formula(
              [
                ref("base", "balance"),
                constant("paid", "2.25"),
                { key: "out", op: "subtract", left: "base", right: "paid" },
              ],
              "out"
            ),
          },
          { key: "balance", kind: "formula", anchor: { row: 2, column: 1 }, formula: formula([total], "total") },
          ...extra.map((item, i) => ({ ...item, kind: "formula", anchor: { row: i + 3, column: 1 } })),
        ],
      },
      {
        key: "detail",
        name: "Detail",
        sections: [
          {
            key: "table",
            kind: "table",
            anchor: { row: 1, column: 1 },
            bindingKey: "source",
            columns: [
              { field: "name", header: "Name" },
              { field: "amount", header: "Amount" },
            ],
            totals: [
              {
                operation: "sum",
                targetField: "amount",
                unit: { kind: "currency", code: "USD", currencyField: "currency" },
              },
            ],
          },
          {
            key: "following",
            kind: "formula",
            anchor: { row: 1, column: 2 },
            placement: { relativeTo: "table", direction: "below", gap: 1 },
            formula: formula([total], "total"),
          },
        ],
      },
    ],
  });
}
function snapshot(def: TemplateDefinition, rows: ReportSourceRow[]): ReportSnapshot {
  const request = defined(compileTemplateSnapshot(def, "2026-11-24", "UTC"), "request");
  const data: ReportSourceResult = {
    source: "factory-containers",
    companyIds: [1, 2],
    columns,
    rows,
    basis: "current-state",
    from: null,
    asOf: null,
    consistency: "single-read-transaction",
    emptyCompanyIds: [1, 2].filter((companyId) => !rows.some((r) => r.companyId === companyId)),
  };
  const proof = describeDataset(
    "source",
    sha256(JSON.stringify(normalizeSourceRequest(request.datasets[0].request))),
    data
  );
  const metadata: Omit<ReportSnapshotMetadata, "sha256"> = {
    version: 1,
    capturedAt: "2026-11-24T12:00:00.000Z",
    reportingDate: "2026-11-24",
    timezone: "UTC",
    companyIds: [1, 2],
    consistency: "single-postgresql-repeatable-read",
    historicalKnowledgeReconstructed: false,
    rowCount: rows.length,
    bytes: proof.bytes,
    uniqueReads: 1,
    datasets: [proof],
  };
  return { metadata: { ...metadata, sha256: sha256(JSON.stringify(metadata)) }, datasets: [{ key: "source", data }] };
}
function plan(def: TemplateDefinition, rows: ReportSourceRow[]) {
  return planReportWorksheets(def, snapshot(def, rows));
}
const result = (p: ReturnType<typeof plan>, sectionKey: string) =>
  p.formulaResults?.find((r) => r.sectionKey === sectionKey)?.value;

describe("report formula engine", () => {
  it("evaluates cross-sheet dependencies irrespective of worksheet and section order", () => {
    const def = definition();
    const p = plan(def, [row(1, "10.10"), row(2, "5.20", 2)]);
    expect(result(p, "balance")).toBe("15.3");
    expect(result(p, "difference")).toBe("13.05");
    expect(Object.isFrozen(p.formulaResults?.[0])).toBe(true);
  });
  it("follows actual table totals and relative positions after growth", () => {
    const def = definition();
    const a = plan(def, [row(1, "10")]);
    const b = plan(def, [row(1, "10"), row(2, "20"), row(3, "30")]);
    expect(result(a, "following")).toBe("10");
    expect(result(b, "following")).toBe("60");
    expect(a.sheets[1].cells.find((c) => c.role === "label")?.row).toBe(5);
    expect(b.sheets[1].cells.find((c) => c.role === "label")?.row).toBe(7);
  });
  it("aggregates dynamic ranges and rounds averages explicitly", () => {
    const extras = (["sum", "min", "max", "average"] as const).map((op) => ({
      key: op,
      formula: formula(
        [
          {
            key: "n",
            op,
            sheetKey: "detail",
            sectionKey: "table",
            field: "amount",
            ...(op === "average" ? { scale: 2 } : {}),
          } as FormulaInstruction,
        ],
        "n"
      ),
    }));
    const def = definition(extras);
    const p = plan(def, [row(1, "1"), row(2, "2"), row(3, "4")]);
    expect(["sum", "min", "max", "average"].map((k) => result(p, k))).toEqual(["7", "1", "4", "2.33"]);
  });
  it("selects records by company-qualified identity, not row order", () => {
    const def = definition([
      {
        key: "selected",
        formula: formula(
          [
            {
              key: "n",
              op: "record",
              sheetKey: "detail",
              sectionKey: "table",
              field: "amount",
              companyId: 2,
              recordId: 7,
            },
          ],
          "n"
        ),
      },
    ]);
    expect(result(plan(def, [row(7, "9", 1), row(7, "40", 2)]), "selected")).toBe("40");
    expect(() => plan(def, [row(7, "9", 1)])).toThrow(expect.objectContaining({ code: "FORMULA_REFERENCE" }));
  });
  it("distinguishes valid empty counts and sums from undefined averages", () => {
    const def = definition([
      {
        key: "count",
        formula: formula([{ key: "n", op: "count", sheetKey: "detail", sectionKey: "table" }], "n", records),
      },
    ]);
    const p = plan(def, []);
    expect(result(p, "balance")).toBe("0");
    expect(result(p, "count")).toBe("0");
    const average = definition([
      {
        key: "average",
        formula: formula(
          [{ key: "n", op: "average", sheetKey: "detail", sectionKey: "table", field: "amount", scale: 2 }],
          "n"
        ),
      },
    ]);
    expect(() => plan(average, [])).toThrow(expect.objectContaining({ code: "FORMULA_VALUE" }));
  });
  it("rejects mixed currencies in the source before evaluating formulas", () => {
    const def = definition();
    expect(() => plan(def, [row(1, "10"), row(2, "20", 2, "EUR")])).toThrow(
      expect.objectContaining({ code: "INVALID_TOTAL" })
    );
  });
  it("rejects incompatible declared currency arithmetic before rendering", () => {
    const def = definition();
    const section = def.worksheets[0].sections[0];
    if (section.kind !== "formula") throw new Error("fixture");
    section.formula.instructions[1] = constant("paid", "10", eur);
    expect(templateDefinitionSchema.safeParse(def).success).toBe(false);
  });
  it("rejects missing and circular formula dependencies", () => {
    const def = definition();
    const section = def.worksheets[0].sections[1];
    if (section.kind !== "formula") throw new Error("fixture");
    section.formula = formula([ref("n", "missing")], "n");
    expect(templateDefinitionSchema.safeParse(def).success).toBe(false);
    section.formula = formula([ref("n", "difference")], "n");
    expect(templateDefinitionSchema.safeParse(def).success).toBe(false);
  });
  it("rejects forward instruction references, duplicate keys and raw formula strings", () => {
    expect(
      reportFormulaSchema.safeParse({
        unit: usd,
        result: "n",
        instructions: [{ key: "n", op: "raw", expression: "WEBSERVICE(1)" }],
      }).success
    ).toBe(false);
    expect(
      reportFormulaSchema.safeParse({
        unit: usd,
        result: "n",
        instructions: [{ key: "n", op: "negate", input: "later" }, constant("later", "1")],
      }).success
    ).toBe(false);
    expect(
      reportFormulaSchema.safeParse({ unit: usd, result: "n", instructions: [constant("n", "1"), constant("n", "2")] })
        .success
    ).toBe(false);
  });
  it("uses explicit rounding, scalar multiplication and typed conditional selection", () => {
    const instructions: FormulaInstruction[] = [
      constant("a", "-1.235"),
      constant("zero", "0"),
      constant("factor", "2", scalar),
      { key: "rounded", op: "round", input: "a", scale: 2 },
      { key: "positive", op: "abs", input: "rounded" },
      { key: "twice", op: "multiply", left: "positive", right: "factor" },
      { key: "out", op: "if", left: "a", right: "zero", comparison: "lt", whenTrue: "twice", whenFalse: "zero" },
    ];
    const def = definition([{ key: "conditional", formula: formula(instructions, "out") }]);
    expect(result(plan(def, []), "conditional")).toBe("2.48");
  });
  it("rejects division by zero and over-budget intermediates", () => {
    const vals = new Map([
      ["a", checked(boundedAmount("1"), usd)],
      ["b", checked(boundedAmount("0"), scalar)],
    ]);
    expect(() => applyArithmetic({ key: "n", op: "divide", left: "a", right: "b", scale: 2 }, vals)).toThrow(
      expect.objectContaining({ code: "FORMULA_VALUE" })
    );
    const large = new Map([
      ["a", checked(boundedAmount("9".repeat(40)), scalar)],
      ["b", checked(boundedAmount("9".repeat(40)), scalar)],
    ]);
    expect(() => applyArithmetic({ key: "n", op: "multiply", left: "a", right: "b" }, large)).toThrow(
      expect.objectContaining({ code: "FORMULA_LIMIT" })
    );
  });
  it("writes calculated results as numeric cells in both output paths", async () => {
    const def = definition();
    const p = plan(def, [row(1, "10")]);
    expect(
      defined(
        renderPlannedWorkbook(p, "Synthetic").getWorksheet("Analysis"),
        'renderPlannedWorkbook.getWorksheet("Analysis")'
      ).getCell("A1").value
    ).toBe(7.75);
    const output = await renderFormattedWorkbook(p);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toArrayBuffer(output.bytes));
    expect(defined(wb.getWorksheet("Analysis"), '"Analysis" worksheet').getCell("A1").type).toBe(
      ExcelJS.ValueType.Number
    );
    expect(defined(wb.getWorksheet("Analysis"), '"Analysis" worksheet').getCell("A1").value).toBe(7.75);
  });
});
