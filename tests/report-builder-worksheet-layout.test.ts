import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  compileTemplateSnapshot,
  templateDefinitionSchema,
  type TemplateDefinition,
} from "../shared/reportBuilder/templateDefinition";
import type { ReportSourceResult, ReportSourceRow } from "../shared/reportBuilder/dataSources";
import type { ReportSnapshot, ReportSnapshotMetadata } from "../shared/reportBuilder/snapshot";
import { planReportWorksheets } from "../server/services/reportBuilder/report-generation/worksheetPlanner";
import { renderPlannedWorkbook } from "../server/services/reportBuilder/automation-grant/worksheetRenderer";
import {
  describeDataset,
  normalizeSourceRequest,
  sha256,
} from "../server/services/reportBuilder/automation-grant/snapshotProvenance";
import { defined } from "@shared/defined";

const columns = [
  { key: "companyId", type: "integer", nullable: false },
  { key: "recordId", type: "integer", nullable: false },
  { key: "destination", type: "text", nullable: false },
  { key: "amount", type: "decimal", nullable: true },
  { key: "currency", type: "text", nullable: false },
] as const;
const row = (id: number, destination: string, amount: string | null = "0.10", currency = "USD"): ReportSourceRow => ({
  companyId: 1,
  recordId: id,
  destination,
  amount,
  currency,
});
function definition() {
  return templateDefinitionSchema.parse({
    version: 1,
    origin: "blank",
    importReview: "not-required",
    bindings: [{ key: "containers", source: "factory-containers", companyIds: [1], period: { mode: "current" } }],
    worksheets: [
      {
        key: "git",
        name: "Synthetic GIT",
        sections: [
          {
            key: "after",
            kind: "label",
            text: "Next group",
            anchor: { row: 20, column: 1 },
            span: 2,
            placement: { relativeTo: "left", direction: "below", gap: 1 },
          },
          {
            key: "left",
            kind: "table",
            anchor: { row: 1, column: 1 },
            bindingKey: "containers",
            columns: [
              { field: "destination", header: "Destination" },
              { field: "amount", header: "Amount" },
            ],
            filters: [{ field: "destination", equals: "A" }],
            totals: [
              {
                operation: "sum",
                targetField: "amount",
                unit: { kind: "currency", code: "USD", currencyField: "currency" },
              },
            ],
          },
          {
            key: "right",
            kind: "table",
            anchor: { row: 1, column: 5 },
            bindingKey: "containers",
            columns: [
              { field: "destination", header: "Destination" },
              { field: "recordId", header: "ID" },
            ],
            filters: [{ field: "destination", equals: "B" }],
            totals: [{ operation: "count", targetField: "recordId" }],
          },
          {
            key: "farRight",
            kind: "label",
            text: "Side note",
            anchor: { row: 1, column: 9 },
            placement: { relativeTo: "right", direction: "right", gap: 1 },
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
    companyIds: [1],
    columns,
    rows,
    basis: "current-state",
    from: null,
    asOf: null,
    consistency: "single-read-transaction",
    emptyCompanyIds: rows.length ? [] : [1],
  };
  const proof = describeDataset(
    "containers",
    sha256(JSON.stringify(normalizeSourceRequest(request.datasets[0].request))),
    data
  );
  const metadata: Omit<ReportSnapshotMetadata, "sha256"> = {
    version: 1,
    capturedAt: "2026-11-24T12:00:00.000Z",
    reportingDate: "2026-11-24",
    timezone: "UTC",
    companyIds: [1],
    consistency: "single-postgresql-repeatable-read",
    historicalKnowledgeReconstructed: false,
    rowCount: rows.length,
    bytes: proof.bytes,
    uniqueReads: 1,
    datasets: [proof],
  };
  return {
    metadata: { ...metadata, sha256: sha256(JSON.stringify(metadata)) },
    datasets: [{ key: "containers", data }],
  };
}
const ranges = (plan: ReturnType<typeof planReportWorksheets>) =>
  new Map(plan.sheets[0].sections.map((s) => [s.key, s]));

describe("dynamic worksheet planner", () => {
  it("grows and shrinks dependent sections without moving the independent table", () => {
    const def = definition();
    const small = ranges(planReportWorksheets(def, snapshot(def, [row(1, "A"), row(2, "B")])));
    const large = ranges(
      planReportWorksheets(def, snapshot(def, [row(1, "A"), row(2, "B"), row(3, "A"), row(4, "A")]))
    );
    expect(small.get("after")?.bounds.top).toBe(5);
    expect(large.get("after")?.bounds.top).toBe(7);
    expect(small.get("right")?.bounds).toEqual(large.get("right")?.bounds);
    expect(large.get("farRight")?.bounds.left).toBe(8);
    expect(large.get("left")?.columns[1].data).toEqual({ top: 2, left: 2, bottom: 4, right: 2 });
  });
  it("produces exact decimal totals and filtered record counts at actual footer rows", () => {
    const def = definition();
    const plan = planReportWorksheets(def, snapshot(def, [row(1, "A", "0.1"), row(2, "A", "0.2"), row(3, "B")]));
    const cells = plan.sheets[0].cells;
    expect(cells.find((c) => c.row === 4 && c.column === 2)).toMatchObject({ value: "0.3", role: "footer" });
    expect(cells.find((c) => c.row === 3 && c.column === 6)).toMatchObject({ value: 1, role: "footer" });
    expect(Object.isFrozen(plan.sheets[0].sections[0].bounds)).toBe(true);
  });
  it("renders legitimate empty data distinctly from a missing required dataset", () => {
    const def = definition();
    const plan = planReportWorksheets(def, snapshot(def, []));
    expect(ranges(plan).get("left")).toMatchObject({ data: null, rowCount: 0, empty: { top: 2 }, footer: { top: 3 } });
    expect(plan.sheets[0].cells.some((c) => c.role === "empty" && c.value === "No records")).toBe(true);
    expect(() => planReportWorksheets(def, null)).toThrow(expect.objectContaining({ code: "MISSING_DATASET" }));
    const left = def.worksheets[0].sections.find((s) => s.key === "left");
    if (left?.kind !== "table") throw new Error("fixture");
    left.allowEmpty = false;
    expect(() => planReportWorksheets(def, snapshot(def, []))).toThrow(
      expect.objectContaining({ code: "EMPTY_REQUIRED_TABLE" })
    );
  });
  it("fails rather than overwriting a fixed section when a table grows", () => {
    const def = definition();
    def.worksheets[0].sections.push({
      kind: "label",
      key: "fixed",
      anchor: { row: 4, column: 2 },
      text: "Fixed",
      span: 1,
    });
    expect(() => planReportWorksheets(def, snapshot(def, [row(1, "A"), row(2, "A")]))).toThrow(
      expect.objectContaining({ code: "COLLISION" })
    );
  });
  it("rejects missing and cyclic dependencies", () => {
    const def = definition();
    def.worksheets[0].sections[0].placement = { relativeTo: "missing", direction: "below", gap: 0 };
    expect(templateDefinitionSchema.safeParse(def).success).toBe(false);
    def.worksheets[0].sections[0].placement = { relativeTo: "left", direction: "below", gap: 0 };
    def.worksheets[0].sections[1].placement = { relativeTo: "after", direction: "below", gap: 0 };
    expect(templateDefinitionSchema.safeParse(def).success).toBe(false);
  });
  it("blocks missing, mixed-currency and null monetary totals", () => {
    const def = definition();
    for (const records of [[row(1, "A", null)], [row(1, "A", "10", "EUR")]]) {
      expect(() => planReportWorksheets(def, snapshot(def, records))).toThrow(
        expect.objectContaining({ code: "INVALID_TOTAL" })
      );
    }
  });
  it("rejects mismatched or modified snapshots", () => {
    const def = definition();
    const captured = snapshot(def, [row(1, "A")]);
    def.bindings[0].maxRows = 10;
    expect(() => planReportWorksheets(def, captured)).toThrow(expect.objectContaining({ code: "SNAPSHOT_MISMATCH" }));
    const original = definition();
    const modified = {
      ...captured,
      datasets: [{ key: "containers", data: { ...captured.datasets[0].data, rows: [row(1, "A", "99")] } }],
    };
    expect(() => planReportWorksheets(original, modified)).toThrow(
      expect.objectContaining({ code: "SNAPSHOT_MISMATCH" })
    );
  });
  it("rejects excessive section coordinates", () => {
    const def = definition();
    def.worksheets[0].sections[1].anchor.column = 512;
    expect(() => planReportWorksheets(def, snapshot(def, []))).toThrow(
      expect.objectContaining({ code: "LAYOUT_LIMIT" })
    );
  });
});

describe("worksheet rendering", () => {
  it("writes typed Excel values and preserves explicit merged labels after serialization", async () => {
    const def = definition();
    const plan = planReportWorksheets(def, snapshot(def, [row(1, "A", "0.10"), row(2, "A", "0.20")]));
    const output = renderPlannedWorkbook(plan, "Synthetic");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await output.xlsx.writeBuffer());
    const sheet = defined(wb.getWorksheet("Synthetic GIT"), '"Synthetic GIT" worksheet');
    expect(sheet.getCell("B2").value).toBe(0.1);
    expect(sheet.getCell("B4").value).toBe(0.3);
    expect(sheet.getCell("A6").value).toBe("Next group");
    expect(sheet.getCell("B6").isMerged).toBe(true);
  });
  it("writes formula-like text as text, not an executable formula", () => {
    const def = definition();
    const label = def.worksheets[0].sections[0];
    if (label.kind !== "label") throw new Error("fixture");
    label.text = "=1+1";
    const plan = planReportWorksheets(def, snapshot(def, []));
    const sheet = defined(renderPlannedWorkbook(plan, "Synthetic").getWorksheet("Synthetic GIT"), "sheet");
    expect(sheet.getCell("A5").type).toBe(ExcelJS.ValueType.String);
    expect(sheet.getCell("A5").value).toBe("=1+1");
  });
  it("blocks numeric values exceeding Excel precision rather than silently rounding", () => {
    const def = definition();
    const plan = planReportWorksheets(def, snapshot(def, [row(1, "A", "1234567890123456")]));
    expect(() => renderPlannedWorkbook(plan, "Synthetic")).toThrow(expect.objectContaining({ code: "UNSAFE_VALUE" }));
  });
  it("does not silently render an imported workbook without original style integration", () => {
    const def = { ...definition(), origin: "imported" as const, importReview: "reviewed" as const };
    const plan = planReportWorksheets(def, snapshot(def, []));
    expect(() => renderPlannedWorkbook(plan, "Synthetic")).toThrow(
      expect.objectContaining({ code: "IMPORT_STYLE_PENDING" })
    );
  });
});
