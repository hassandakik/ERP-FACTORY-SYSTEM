import ExcelJS from "exceljs";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  templateDefinitionSchema,
  compileTemplateSnapshot,
  type TemplateDefinition,
} from "../shared/reportBuilder/templateDefinition";
import type { ReportSourceResult, ReportSourceRow } from "../shared/reportBuilder/dataSources";
import type { ReportSnapshot, ReportSnapshotMetadata } from "../shared/reportBuilder/snapshot";
import { prepareWorkbookImport } from "../server/services/reportBuilder/import-template-draft/excelImport";
import { planReportWorksheets } from "../server/services/reportBuilder/report-generation/worksheetPlanner";
import { renderFormattedWorkbook } from "../server/services/reportBuilder/automation-grant/formattedWorkbook";
import { renderPlannedWorkbook } from "../server/services/reportBuilder/automation-grant/worksheetRenderer";
import {
  describeDataset,
  normalizeSourceRequest,
  sha256,
} from "../server/services/reportBuilder/automation-grant/snapshotProvenance";
import { readBoundedWorkbookZip } from "../server/services/reportBuilder/automation-grant/importZip";
import { parseXml, child, children } from "../server/services/reportBuilder/automation-grant/importXml";
import { StyleRegistry } from "../server/services/reportBuilder/automation-grant/styleRegistry";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { defined } from "@shared/defined";

const columns = [
  { key: "companyId", type: "integer", nullable: false },
  { key: "recordId", type: "integer", nullable: false },
  { key: "destination", type: "text", nullable: false },
  { key: "amount", type: "decimal", nullable: false },
  { key: "currency", type: "text", nullable: false },
] as const;
function definition(imported = true) {
  return templateDefinitionSchema.parse({
    version: 1,
    origin: imported ? "imported" : "blank",
    importReview: imported ? "reviewed" : "not-required",
    bindings: [{ key: "rows", source: "factory-containers", companyIds: [1], period: { mode: "current" } }],
    worksheets: [
      {
        key: "sheet",
        name: "Report",
        sections: [
          {
            key: "table",
            kind: "table",
            anchor: { row: 4, column: 3 },
            bindingKey: "rows",
            columns: [
              { field: "destination", header: "Destination" },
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
        ],
        formatting: {
          ...(imported
            ? {
                imported: {
                  sourceSheet: "Layout",
                  reviewedOmissions: true,
                  samples: [{ sectionKey: "table", sourceColumn: 1, headerRow: 1, detailRows: [2, 3], footerRow: 4 }],
                },
              }
            : {}),
          rules: [
            {
              key: "negative",
              sectionKey: "table",
              field: "amount",
              conditionField: "amount",
              condition: { operator: "lt", value: "0" },
              style: { fill: "#FF0000" },
            },
          ],
        },
      },
    ],
  });
}
function snapshot(def: TemplateDefinition, amounts: string[]): ReportSnapshot {
  const request = defined(compileTemplateSnapshot(def, "2026-11-24", "UTC"), "request");
  const rows: ReportSourceRow[] = amounts.map((amount, i) => ({
    companyId: 1,
    recordId: i + 1,
    destination: "A",
    amount,
    currency: "USD",
  }));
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
    "rows",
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
  return { metadata: { ...metadata, sha256: sha256(JSON.stringify(metadata)) }, datasets: [{ key: "rows", data }] };
}
async function sourceArtifact() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Layout");
  const fills = ["FF224466", "FFEEEEEE", "FFFFFFFF", "FF22CC44"];
  for (let r = 1; r <= 4; r++)
    for (let c = 1; c <= 2; c++) {
      const cell = ws.getCell(r, c);
      cell.value = "synthetic-old-value";
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fills[r - 1] } };
      cell.font = { name: "Arial", size: 12, bold: r === 1 || r === 4 };
      if (c === 2) cell.numFmt = "#,##0.00";
    }
  ws.getColumn(1).width = 23;
  ws.getColumn(2).width = 16;
  ws.getRow(1).height = 25;
  const imported = await prepareWorkbookImport(Buffer.from(await wb.xlsx.writeBuffer()));
  return { bytes: imported.layoutBytes, sha256: imported.sha256 };
}
async function load(bytes: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(toArrayBuffer(bytes));
  return defined(wb.getWorksheet("Report"), '"Report" worksheet');
}
const color = (cell: ExcelJS.Cell) => (cell.fill as ExcelJS.FillPattern).fgColor?.argb;

describe("report formatting", () => {
  it("moves original styles, repeating sample rows, dimensions and totals with the data", async () => {
    const def = definition();
    const artifact = await sourceArtifact();
    const plan = planReportWorksheets(def, snapshot(def, ["1", "2", "3", "4"]));
    const result = await renderFormattedWorkbook(plan, artifact);
    const ws = await load(result.bytes);
    expect(color(ws.getCell("C4"))).toBe("FF224466");
    expect(color(ws.getCell("D5"))).toBe("FFEEEEEE");
    expect(color(ws.getCell("D6"))).toBe("FFFFFFFF");
    expect(color(ws.getCell("D7"))).toBe("FFEEEEEE");
    expect(color(ws.getCell("D9"))).toBe("FF22CC44");
    expect(ws.getCell("D9").value).toBe(10);
    expect(ws.getCell("D9").numFmt).toBe("#,##0.00");
    expect(ws.getColumn(3).width).toBe(23);
    expect(ws.getRow(4).height).toBe(25);
    expect(ws.getCell("A1").value).toBeNull();
    const sourceParts = readBoundedWorkbookZip(artifact.bytes);
    const output = readBoundedWorkbookZip(result.bytes);
    expect(output.get("xl/theme/theme1.xml")?.toString()).toBe(sourceParts.get("xl/theme/theme1.xml")?.toString());
    expect(result.sha256).toBe(createHash("sha256").update(result.bytes).digest("hex"));
  });
  it("overlays conditional colors without changing original header or footer styles", async () => {
    const def = definition();
    const ws = await load(
      (await renderFormattedWorkbook(planReportWorksheets(def, snapshot(def, ["-5", "2"])), await sourceArtifact()))
        .bytes
    );
    expect(color(ws.getCell("D5"))).toBe("FFFF0000");
    expect(color(ws.getCell("C5"))).toBe("FFEEEEEE");
    expect(color(ws.getCell("D7"))).toBe("FF22CC44");
    expect(ws.getCell("D5").font.name).toBe("Arial");
    expect(ws.getCell("D5").numFmt).toBe("#,##0.00");
  });
  it("preserves base style IDs and deduplicates repeated overrides", () => {
    const registry = new StyleRegistry();
    const id = registry.variant(0, { fill: "#FF0000", bold: true });
    expect(id).toBeGreaterThan(0);
    expect(registry.variant(0, { fill: "#FF0000", bold: true })).toBe(id);
    expect(registry.variant(0, {})).toBe(0);
    const root = parseXml(Buffer.from(registry.xml()));
    expect(children(defined(child(root, "cellXfs"), 'child(root, "cellXfs")'), "xf")).toHaveLength(2);
  });
  it("supports native formatting, literal cell text and first matching rule precedence", async () => {
    const def = definition(false);
    const sheet = def.worksheets[0];
    defined(sheet.formatting, "sheet.formatting").rules.push({
      ...defined(sheet.formatting, "sheet.formatting").rules[0],
      key: "second",
      style: { fill: "#00FF00" },
    });
    sheet.sections.push({ kind: "label", key: "literal", anchor: { row: 1, column: 1 }, text: "=1+1", span: 1 });
    const plan = planReportWorksheets(def, snapshot(def, ["-1"]));
    expect(() => renderPlannedWorkbook(plan, "Synthetic")).toThrow(expect.objectContaining({ code: "FORMAT_CONFIG" }));
    const ws = await load((await renderFormattedWorkbook(plan)).bytes);
    expect(color(ws.getCell("D5"))).toBe("FFFF0000");
    expect(ws.getCell("A1").value).toBe("=1+1");
    expect(ws.getCell("A1").type).toBe(ExcelJS.ValueType.String);
  });
  it("requires an approved imported mapping and verifies artifact integrity", async () => {
    const def = definition();
    const artifact = await sourceArtifact();
    const plan = planReportWorksheets(def, snapshot(def, ["1"]));
    await expect(renderFormattedWorkbook(plan)).rejects.toMatchObject({ code: "FORMAT_CONFIG" });
    await expect(renderFormattedWorkbook(plan, { ...artifact, sha256: "0".repeat(64) })).rejects.toMatchObject({
      code: "FORMAT_CONFIG",
    });
    defined(
      defined(def.worksheets[0].formatting, "def.worksheets[0].formatting").imported,
      "formatting.imported"
    ).samples[0].footerRow = undefined;
    await expect(
      renderFormattedWorkbook(planReportWorksheets(def, snapshot(def, ["1"])), artifact)
    ).rejects.toMatchObject({ code: "FORMAT_CONFIG" });
  });
  it("blocks missing sample styles rather than silently substituting defaults", async () => {
    const def = definition();
    const artifact = await sourceArtifact();
    defined(
      defined(def.worksheets[0].formatting, "def.worksheets[0].formatting").imported,
      "formatting.imported"
    ).samples[0].detailRows = [20];
    await expect(
      renderFormattedWorkbook(planReportWorksheets(def, snapshot(def, ["1"])), artifact)
    ).rejects.toMatchObject({ code: "FORMAT_CONFIG" });
  });
  it("requires explicit resolution of conflicting shared column dimensions", async () => {
    const def = definition();
    const sheet = def.worksheets[0];
    const original = sheet.sections[0];
    if (original.kind !== "table") throw new Error("fixture");
    sheet.sections.push({ ...original, key: "second", anchor: { row: 20, column: 2 } });
    defined(defined(sheet.formatting, "sheet.formatting").imported, "sheet.formatting.imported").samples.push({
      ...defined(defined(sheet.formatting, "sheet.formatting").imported, "sheet.formatting.imported").samples[0],
      sectionKey: "second",
    });
    const artifact = await sourceArtifact();
    await expect(
      renderFormattedWorkbook(planReportWorksheets(def, snapshot(def, ["1"])), artifact)
    ).rejects.toMatchObject({ code: "FORMAT_CONFIG" });
    defined(sheet.formatting, "sheet.formatting").columnWidths.push({ column: 3, width: 20 });
    const ws = await load(
      (await renderFormattedWorkbook(planReportWorksheets(def, snapshot(def, ["1"])), artifact)).bytes
    );
    expect(ws.getColumn(3).width).toBe(20);
  });
  it("rejects invalid numeric rule types even for empty data", async () => {
    const def = definition(false);
    defined(def.worksheets[0].formatting, "def.worksheets[0].formatting").rules[0].conditionField = "destination";
    await expect(renderFormattedWorkbook(planReportWorksheets(def, snapshot(def, [])))).rejects.toMatchObject({
      code: "FORMAT_CONFIG",
    });
  });
  it("rejects unknown formatting keys and arbitrary formulas in rules", () => {
    const def = definition(false);
    const config = defined(def.worksheets[0].formatting, "config");
    expect(
      templateDefinitionSchema.safeParse({
        ...def,
        worksheets: [
          {
            ...def.worksheets[0],
            formatting: {
              ...config,
              rules: [{ ...config.rules[0], conditionField: "unknown" }],
            },
          },
        ],
      }).success
    ).toBe(false);
    expect(
      templateDefinitionSchema.safeParse({
        ...def,
        worksheets: [
          {
            ...def.worksheets[0],
            formatting: {
              ...config,
              rules: [{ ...config.rules[0], condition: { operator: "formula", value: "A1>0" } }],
            },
          },
        ],
      }).success
    ).toBe(false);
  });
});
