import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { compileTemplateSnapshot, templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import type { ReportCellValue, ReportSourceResult, ReportSourceRow } from "../shared/reportBuilder/dataSources";
import type { ReportSnapshot, ReportSnapshotMetadata } from "../shared/reportBuilder/snapshot";
import type { PlannedCell, WorksheetPlan } from "../shared/reportBuilder/worksheetLayout";
import { planReportWorksheets } from "../server/services/reportBuilder/report-generation/worksheetPlanner";
import { renderFormattedWorkbook } from "../server/services/reportBuilder/automation-grant/formattedWorkbook";
import { verifyGeneratedWorkbook } from "../server/services/reportBuilder/report-generation/qualityWorkbook";
import {
  reconcileDataset,
  reconcilePlan,
} from "../server/services/reportBuilder/report-generation/qualityReconciliation";
import {
  describeDataset,
  normalizeSourceRequest,
  sha256,
} from "../server/services/reportBuilder/automation-grant/snapshotProvenance";

// Independent tamper checks for reconcilePlan: every restructured section and
// source verifier must still turn a wrong value into the same issue code.
const ledger: ReportSourceRow = {
  companyId: 1,
  recordId: 21,
  kind: "ledger",
  name: "Ledger cash",
  currency: "USD",
  openingSideAssumed: false,
  opening: "50.00",
  periodDebit: "20.00",
  periodCredit: "5.00",
  closing: "65.00",
};
const vendor: ReportSourceRow = {
  companyId: 1,
  recordId: 22,
  kind: "supplier",
  name: "Vendor",
  currency: "USD",
  openingSideAssumed: false,
  opening: "-10.00",
  periodDebit: "2.00",
  periodCredit: "7.00",
  closing: "-15.00",
};
const balanceColumns = [
  { key: "companyId", type: "integer", nullable: false },
  { key: "recordId", type: "integer", nullable: false },
  { key: "kind", type: "text", nullable: false },
  { key: "name", type: "text", nullable: false },
  { key: "currency", type: "text", nullable: false },
  { key: "openingSideAssumed", type: "boolean", nullable: false },
  { key: "opening", type: "decimal", nullable: false },
  { key: "periodDebit", type: "decimal", nullable: false },
  { key: "periodCredit", type: "decimal", nullable: false },
  { key: "closing", type: "decimal", nullable: false },
] as const;
function buildDefinition(presentation: "combined" | "detailed" | "both" | "by-company" = "both") {
  return templateDefinitionSchema.parse({
    version: 1,
    origin: "blank",
    importReview: "not-required",
    bindings: [
      {
        key: "books",
        source: "account-balances",
        companyIds: [1],
        accountSelections: [
          { companyId: 1, accountKind: "ledger", accountId: 21 },
          { companyId: 1, accountKind: "supplier", accountId: 22 },
        ],
        period: { mode: "month-to-date" },
      },
    ],
    worksheets: [
      {
        key: "overview",
        name: "Overview",
        sections: [
          { key: "heading", kind: "label", text: "Books", span: 2, anchor: { row: 1, column: 1 } },
          {
            key: "net",
            kind: "formula",
            anchor: { row: 2, column: 1 },
            formula: {
              unit: { kind: "currency", code: "USD" },
              instructions: [
                {
                  key: "n",
                  op: "financial",
                  sheetKey: "groups",
                  sectionKey: "analysis",
                  target: { kind: "grand" },
                  metric: "closing",
                },
              ],
              result: "n",
            },
          },
          {
            key: "accounts",
            kind: "table",
            anchor: { row: 4, column: 1 },
            bindingKey: "books",
            columns: [
              { field: "name", header: "Account" },
              { field: "closing", header: "Closing" },
              { field: "recordId", header: "Record" },
            ],
            totals: [{ operation: "count", targetField: "recordId" }],
          },
        ],
      },
      {
        key: "groups",
        name: "Groups",
        sections: [
          {
            key: "analysis",
            kind: "financial",
            anchor: { row: 1, column: 1 },
            financial: {
              groups: [{ key: "books", label: "Books", bindingKey: "books" }],
              presentation,
              columns: [
                { field: "label", header: "Label" },
                { field: "rowType", header: "Type" },
                { field: "companyId", header: "Company" },
                { field: "closing", header: "Closing USD" },
                { field: "movement", header: "Movement USD" },
              ],
              grandTotal: true,
            },
          },
        ],
      },
    ],
  });
}
type Definition = ReturnType<typeof buildDefinition>;
function buildSnapshot(def: Definition, rows: ReportSourceRow[] = [ledger, vendor]): ReportSnapshot {
  const request = compileTemplateSnapshot(def, "2026-11-24", "UTC");
  if (!request) throw Error("fixture");
  const datasets = request.datasets.map(({ key, request: source }) => {
    const data: ReportSourceResult = {
      source: "account-balances",
      companyIds: source.companyIds,
      columns: balanceColumns,
      rows,
      basis: "posted-ledger-usd",
      from: source.from ?? null,
      asOf: source.asOf ?? null,
      consistency: "single-read-transaction",
      emptyCompanyIds: [],
    };
    return { key, data };
  });
  const proofs = datasets.map(({ key, data }, i) =>
    describeDataset(key, sha256(JSON.stringify(normalizeSourceRequest(request.datasets[i].request))), data)
  );
  const metadata: Omit<ReportSnapshotMetadata, "sha256"> = {
    version: 1,
    capturedAt: "2026-11-24T12:00:00.000Z",
    reportingDate: "2026-11-24",
    timezone: "UTC",
    companyIds: [1],
    consistency: "single-postgresql-repeatable-read",
    historicalKnowledgeReconstructed: false,
    rowCount: proofs.reduce((s, p) => s + p.rowCount, 0),
    bytes: proofs.reduce((s, p) => s + p.bytes, 0),
    uniqueReads: 1,
    datasets: proofs,
  };
  return { metadata: { ...metadata, sha256: sha256(JSON.stringify(metadata)) }, datasets };
}
function fixture(presentation?: "combined" | "detailed" | "both" | "by-company") {
  const definition = buildDefinition(presentation);
  const snapshot = buildSnapshot(definition);
  return { definition, snapshot, plan: planReportWorksheets(definition, snapshot) };
}
const errors = (issues: ReturnType<typeof reconcilePlan>) => issues.filter((i) => i.severity === "error");
function withCell(
  plan: WorksheetPlan,
  sheet: number,
  match: (cell: PlannedCell) => boolean,
  value: PlannedCell["value"]
): WorksheetPlan {
  let changed = 0;
  const sheets = plan.sheets.map((s, i) =>
    i !== sheet
      ? s
      : {
          ...s,
          cells: s.cells.map((cell) => {
            if (!match(cell)) return cell;
            changed++;
            return { ...cell, value };
          }),
        }
  );
  expect(changed).toBeGreaterThan(0);
  return { ...plan, sheets };
}
function sectionRange(plan: WorksheetPlan, sheet: number, key: string) {
  const range = plan.sheets[sheet].sections.find((s) => s.key === key);
  if (!range) throw Error("fixture");
  return range;
}
const sectionFailure = (sheetKey: string, sectionKey: string) => ({
  code: "SECTION_RECONCILIATION_FAILED",
  severity: "error",
  sheetKey,
  sectionKey,
});

describe("plan reconciliation tamper checks", () => {
  it("accepts an untouched plan for every financial presentation", () => {
    for (const mode of ["combined", "detailed", "both", "by-company"] as const) {
      const { definition, snapshot, plan } = fixture(mode);
      expect(errors(reconcilePlan(definition, snapshot, plan))).toEqual([]);
    }
  });
  it("refuses plan envelopes that do not match the snapshot or definition", () => {
    const { definition, snapshot, plan } = fixture();
    expect(() => reconcilePlan(definition, snapshot, { ...plan, snapshotSha256: "f".repeat(64) })).toThrow();
    expect(() => reconcilePlan(definition, snapshot, { ...plan, sheets: plan.sheets.slice(1) })).toThrow();
    const counted = { ...snapshot, metadata: { ...snapshot.metadata, rowCount: snapshot.metadata.rowCount + 1 } };
    expect(() => reconcilePlan(definition, counted, { ...plan, snapshotSha256: counted.metadata.sha256 })).toThrow();
    const renamed = { ...plan, sheets: [{ ...plan.sheets[0], name: "Other" }, plan.sheets[1]] };
    expect(() => reconcilePlan(definition, snapshot, renamed)).toThrow();
  });
  it("reports tampered captured source rows as SOURCE_RECONCILIATION_FAILED", () => {
    const { definition, plan } = fixture();
    for (const rows of [
      [{ ...ledger, closing: "66.00" }, vendor],
      [ledger, { ...vendor, recordId: 99 }],
      [ledger],
      [{ ...ledger, companyId: 2 }, vendor],
    ]) {
      const snapshot = buildSnapshot(definition, rows);
      const issues = reconcilePlan(definition, snapshot, { ...plan, snapshotSha256: snapshot.metadata.sha256 });
      expect(issues).toContainEqual({ code: "SOURCE_RECONCILIATION_FAILED", severity: "error", bindingKey: "books" });
    }
  });
  it("reports tampered label, table, footer and formula cells per section", () => {
    const { definition, snapshot, plan } = fixture();
    const table = sectionRange(plan, 0, "accounts");
    const closingColumn = table.columns.find((c) => c.field === "closing")?.column;
    const nameColumn = table.columns.find((c) => c.field === "name")?.column;
    const countColumn = table.columns.find((c) => c.field === "recordId")?.column;
    const cases: [WorksheetPlan, string][] = [
      [withCell(plan, 0, (c) => c.value === "Books" && c.row === 1, "Ledgers"), "heading"],
      [withCell(plan, 0, (c) => c.row === table.data?.top && c.column === closingColumn, "65.01"), "accounts"],
      [withCell(plan, 0, (c) => c.row === table.header?.top && c.column === nameColumn, "Name"), "accounts"],
      [withCell(plan, 0, (c) => c.row === table.footer?.top && c.column === countColumn, 3), "accounts"],
      [{ ...plan, formulaResults: plan.formulaResults?.map((r) => ({ ...r, value: "1" })) }, "net"],
    ];
    for (const [tampered, key] of cases)
      expect(errors(reconcilePlan(definition, snapshot, tampered))).toEqual([sectionFailure("overview", key)]);
  });
  it("reports a section missing from the plan", () => {
    const { definition, snapshot, plan } = fixture();
    const dropped = [{ ...plan.sheets[0], sections: plan.sheets[0].sections.filter((s) => s.key !== "heading") }];
    expect(() => reconcilePlan(definition, snapshot, { ...plan, sheets: [...dropped, plan.sheets[1]] })).toThrow();
    const renamed = plan.sheets[0].sections.map((s) => (s.key === "heading" ? { ...s, key: "other" } : s));
    const missing = { ...plan, sheets: [{ ...plan.sheets[0], sections: renamed }, plan.sheets[1]] };
    expect(errors(reconcilePlan(definition, snapshot, missing))).toEqual([
      { code: "SECTION_MISSING", severity: "error", sheetKey: "overview", sectionKey: "heading" },
    ]);
  });
  it("reports tampered financial display rows, group results and grand totals", () => {
    for (const mode of ["combined", "detailed", "both", "by-company"] as const) {
      const { definition, snapshot, plan } = fixture(mode);
      const range = sectionRange(plan, 1, "analysis");
      const closing = range.columns.find((c) => c.field === "closing")?.column;
      const result = plan.financialResults?.[0];
      if (!result?.grandTotal) throw Error("fixture");
      const grandTotal = result.grandTotal;
      const cases: WorksheetPlan[] = [
        withCell(plan, 1, (c) => c.row === range.data?.top && c.column === closing, "1.00"),
        withCell(plan, 1, (c) => c.row === range.footer?.top && c.column === closing, "1.00"),
        withCell(plan, 1, (c) => c.row === range.header?.top && c.column === closing, "Closing"),
        {
          ...plan,
          financialResults: [
            { ...result, groups: result.groups.map((g) => ({ ...g, values: grandTotal.values, members: [] })) },
          ],
        },
        {
          ...plan,
          financialResults: [
            { ...result, grandTotal: { ...grandTotal, values: { ...grandTotal.values, closing: "1.00" } } },
          ],
        },
        {
          ...plan,
          financialResults: [
            { ...result, groups: result.groups.map((g) => ({ ...g, sign: "credit-positive" as const })) },
          ],
        },
        { ...plan, financialResults: [] },
      ];
      for (const tampered of cases)
        expect(errors(reconcilePlan(definition, snapshot, tampered))).toEqual([sectionFailure("groups", "analysis")]);
    }
  });
  it("caps the collected issues with QUALITY_ISSUE_LIMIT", () => {
    const { definition, snapshot, plan } = fixture();
    const label = definition.worksheets[0].sections[0];
    const heading = sectionRange(plan, 0, "heading");
    const labels = Array.from({ length: 127 }, (_, i) => ({
      ...label,
      key: "label" + i,
      anchor: { row: i + 1, column: 1 },
    }));
    const wide = {
      ...definition,
      worksheets: [{ ...definition.worksheets[0], sections: labels }, definition.worksheets[1]],
    };
    const tampered = {
      ...plan,
      financialResults: [],
      sheets: [
        { ...plan.sheets[0], sections: labels.map((section) => ({ ...heading, key: section.key })), cells: [] },
        plan.sheets[1],
      ],
    };
    const issues = reconcilePlan(wide, snapshot, tampered);
    expect(issues).toHaveLength(128);
    expect(issues.slice(0, 127).every((i) => i.code === "SECTION_RECONCILIATION_FAILED")).toBe(true);
    expect(issues.at(-1)).toEqual({ code: "QUALITY_ISSUE_LIMIT", severity: "error" });
  });
});

const captured = (source: ReportSourceResult["source"], rows: ReportSourceRow[]): ReportSourceResult => ({
  source,
  companyIds: [1],
  columns: [],
  rows,
  emptyCompanyIds: [],
  basis: "posted-ledger-usd",
  from: "2026-11-01",
  asOf: "2026-11-24",
  consistency: "single-read-transaction",
});
describe("dataset reconciliation branches", () => {
  const quote = {
    currency: "EUR",
    baseCurrency: "USD",
    effectiveDate: "2026-11-20",
    source: "INVERSE_RECORDED",
    rateId: 3,
    rateUnitPerBase: "0.8",
    rateBasePerUnit: "1.25",
  };
  const fx: ReportSourceRow = {
    companyId: 1,
    recordId: 1,
    bookCurrency: "USD",
    currency: "USD",
    valuationMode: "translated-usd",
    valuationDate: "2026-11-24",
    closing: "125.000000",
    bookClosingUsd: "120",
    historicalBaseUsd: "120",
    nativeBalances: JSON.stringify({ EUR: "100" }),
    rateEvidence: JSON.stringify([quote]),
  };
  const run = (rows: ReportSourceRow[]) => () => reconcileDataset(captured("account-fx-closing", rows));
  it("accepts inverse translation and native valuation evidence", () => {
    expect(run([fx])).not.toThrow();
    const native = { ...fx, valuationMode: "native", currency: "EUR", closing: "100", rateEvidence: "[]" };
    expect(run([native])).not.toThrow();
  });
  it("refuses every tampered FX evidence field", () => {
    const evidence = (patch: Record<string, unknown>) => JSON.stringify([{ ...quote, ...patch }]);
    for (const row of [
      { ...fx, closing: "125.000001" },
      { ...fx, valuationDate: "2026-11-23" },
      { ...fx, bookCurrency: "EUR" },
      { ...fx, nativeBalances: 5 },
      { ...fx, nativeBalances: "null" },
      { ...fx, nativeBalances: JSON.stringify({ eur: "100" }) },
      { ...fx, nativeBalances: JSON.stringify({ EUR: "1e2" }) },
      { ...fx, nativeBalances: JSON.stringify({ EUR: "100", GBP: "1" }) },
      { ...fx, currency: "EUR" },
      { ...fx, valuationMode: "other" },
      { ...fx, rateEvidence: JSON.stringify([quote, quote]) },
      { ...fx, rateEvidence: evidence({ baseCurrency: "EUR" }) },
      { ...fx, rateEvidence: evidence({ effectiveDate: "2026-11-25" }) },
      { ...fx, rateEvidence: evidence({ rateId: 0 }) },
      { ...fx, rateEvidence: evidence({ source: "TRIANGULATED" }) },
      { ...fx, rateEvidence: evidence({ rateBasePerUnit: "0" }) },
      { ...fx, rateEvidence: evidence({ source: "DIRECT_RECORDED", rateUnitPerBase: "-1" }) },
      { ...fx, valuationMode: "native", currency: "EUR", closing: "101", rateEvidence: "[]" },
      { ...fx, valuationMode: "native", currency: "EUR", closing: "100" },
      { ...fx, bookClosingUsd: "x" },
      { ...fx, historicalBaseUsd: null },
    ])
      expect(run([row])).toThrow();
  });
  it("refuses tampered statement boundaries, ordering and identities", () => {
    const common = { companyId: 1, accountId: 4, accountKind: "bank", currency: "USD" };
    const rows: ReportSourceRow[] = [
      { ...common, recordId: 1, rowKind: "opening", entryId: null, debit: "0", credit: "0", runningBalance: "10" },
      {
        ...common,
        recordId: 2,
        rowKind: "posted",
        entryId: 7,
        bookedDate: "2026-11-02",
        debit: "5",
        credit: "0",
        runningBalance: "15",
      },
      {
        ...common,
        recordId: 3,
        rowKind: "posted",
        entryId: 8,
        bookedDate: "2026-11-03",
        debit: "0",
        credit: "3",
        runningBalance: "12",
      },
      { ...common, recordId: 4, rowKind: "closing", entryId: null, debit: "0", credit: "0", runningBalance: "12" },
    ];
    const statement = (changed: ReportSourceRow[]) => () => reconcileDataset(captured("account-statement", changed));
    const patch = (i: number, values: Record<string, ReportCellValue>) =>
      rows.map((r, j) => (i === j ? { ...r, ...values } : r));
    expect(statement(rows)).not.toThrow();
    for (const changed of [
      rows.slice(0, 1),
      patch(0, { rowKind: "posted" }),
      patch(3, { rowKind: "posted" }),
      patch(1, { currency: "EUR" }),
      patch(1, { accountId: 5 }),
      patch(1, { recordId: 9 }),
      patch(1, { debit: "-5", credit: "0", runningBalance: "5" }),
      patch(1, { credit: "1" }),
      patch(0, { entryId: 3 }),
      patch(3, { debit: "1", runningBalance: "13" }),
      patch(1, { rowKind: "closing" }),
      patch(2, { entryId: 7 }),
      patch(2, { bookedDate: "2026-11-01" }),
      patch(1, { bookedDate: "2026-10-31" }),
      patch(2, { bookedDate: "2026-11-25" }),
      patch(1, { entryId: 0 }),
      patch(2, { runningBalance: "12.01" }),
      patch(3, { runningBalance: "11" }),
    ])
      expect(statement(changed)).toThrow();
  });
});

describe("generated workbook parity tamper checks", () => {
  const staticDefinition = templateDefinitionSchema.parse({
    version: 1,
    origin: "blank",
    importReview: "not-required",
    bindings: [],
    worksheets: [
      {
        key: "only",
        name: "Only",
        sections: [
          { key: "title", kind: "label", text: "Parity", span: 2, anchor: { row: 1, column: 1 } },
          {
            key: "value",
            kind: "formula",
            anchor: { row: 3, column: 2 },
            formula: {
              unit: { kind: "currency", code: "USD" },
              instructions: [{ key: "x", op: "constant", value: "7.25", unit: { kind: "currency", code: "USD" } }],
              result: "x",
            },
          },
        ],
      },
    ],
  });
  async function rewrite(bytes: Buffer, path: string, edit: (xml: string) => string) {
    const zip = await JSZip.loadAsync(bytes);
    const xml = await zip.file(path)?.async("string");
    if (xml === undefined) throw Error("fixture");
    const changed = edit(xml);
    expect(changed).not.toBe(xml);
    zip.file(path, changed);
    return zip.generateAsync({ type: "nodebuffer" });
  }
  it("accepts the rendered workbook and refuses every tampered part", async () => {
    const plan = planReportWorksheets(staticDefinition, null);
    const { bytes } = await renderFormattedWorkbook(plan);
    expect(verifyGeneratedWorkbook(bytes, plan)).toBe(2);
    const sheet = "xl/worksheets/sheet1.xml";
    const edits: [string, (xml: string) => string][] = [
      [sheet, (x) => x.replace("<v>7.25</v>", "<v>7.2500001</v>")],
      [sheet, (x) => x.replace("<v>7.25</v>", "<v>abc</v>")],
      [sheet, (x) => x.replace(/<c r="B3"[^>]*>/, '<c r="B3" t="b">')],
      [sheet, (x) => x.replace(/<c r="B3"[^>]*>/, '<c r="B3" s="9999">')],
      [sheet, (x) => x.replace(/<c r="B3"[^>]*>/, '<c r="B3" t="s">')],
      [sheet, (x) => x.replace("</sheetData>", '<row r="60"><c r="A60"><v>1</v></c></row></sheetData>')],
      [sheet, (x) => x.replace("?>", "?><!DOCTYPE worksheet>")],
      [sheet, (x) => x.replace("Parity", "Parity!")],
      [sheet, (x) => x.replace("</worksheet>", "<extLst/></worksheet>")],
      ["xl/workbook.xml", (x) => x.replace('name="Only"', 'name="Other"')],
      ["xl/workbook.xml", (x) => x.replace('name="Only"', 'name="Only" state="hidden"')],
      [
        "xl/_rels/workbook.xml.rels",
        (x) => x.replace('Target="worksheets/sheet1.xml"', 'Target="worksheets/sheet1.xml" TargetMode="External"'),
      ],
    ];
    for (const [path, edit] of edits) {
      const tampered = await rewrite(bytes, path, edit);
      expect(() => verifyGeneratedWorkbook(tampered, plan)).toThrow();
    }
    const extra = await JSZip.loadAsync(bytes);
    extra.file("xl/worksheets/sheet2.xml", "<worksheet/>");
    const withExtraPart = await extra.generateAsync({ type: "nodebuffer" });
    expect(() => verifyGeneratedWorkbook(withExtraPart, plan)).toThrow();
  });
});
