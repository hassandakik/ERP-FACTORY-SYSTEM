import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  compileTemplateSnapshot,
  templateDefinitionSchema,
  type TemplateDefinition,
  type TemplateFinancial,
} from "../shared/reportBuilder/templateDefinition";
import { financialConfigSchema } from "../shared/reportBuilder/financialAnalysis";
import type { ReportSourceRow, ReportSourceResult } from "../shared/reportBuilder/dataSources";
import type { ReportSnapshot, ReportSnapshotMetadata } from "../shared/reportBuilder/snapshot";
import { prepareFinancialAnalysis } from "../server/services/reportBuilder/financial-amounts/financialAnalysisEngine";
import { planReportWorksheets } from "../server/services/reportBuilder/report-generation/worksheetPlanner";
import { renderFormattedWorkbook } from "../server/services/reportBuilder/automation-grant/formattedWorkbook";
import { renderPlannedWorkbook } from "../server/services/reportBuilder/automation-grant/worksheetRenderer";
import {
  describeDataset,
  normalizeSourceRequest,
  sha256,
} from "../server/services/reportBuilder/automation-grant/snapshotProvenance";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { defined } from "@shared/defined";

const usd = { kind: "currency", code: "USD" } as const;
const cash = { companyId: 1, accountKind: "ledger", accountId: 11 } as const;
const bank = { companyId: 2, accountKind: "bank", accountId: 11 } as const;
const payable = { companyId: 2, accountKind: "supplier", accountId: 12 } as const;
const amounts = (opening: string, debit: string, credit: string, closing: string) => ({
  opening,
  periodDebit: debit,
  periodCredit: credit,
  closing,
});
const a: ReportSourceRow = {
  companyId: 1,
  recordId: 11,
  kind: "ledger",
  name: "Cash A",
  currency: "USD",
  openingSideAssumed: false,
  ...amounts("100.00", "30.00", "10.00", "120.00"),
};
const b: ReportSourceRow = {
  companyId: 2,
  recordId: 11,
  kind: "bank",
  name: "Bank B",
  currency: "USD",
  openingSideAssumed: false,
  ...amounts("40.00", "10.00", "5.00", "45.00"),
};
const c: ReportSourceRow = {
  companyId: 2,
  recordId: 12,
  kind: "supplier",
  name: "Supplier C",
  currency: "USD",
  openingSideAssumed: false,
  ...amounts("-20.00", "5.00", "15.00", "-30.00"),
};
const columns = [
  { field: "label", header: "Account/group" },
  { field: "companyId", header: "Company" },
  { field: "rowType", header: "Row type" },
  { field: "sign", header: "Sign" },
  { field: "opening", header: "Opening USD" },
  { field: "debit", header: "Debit USD" },
  { field: "credit", header: "Credit USD" },
  { field: "movement", header: "Movement USD" },
  { field: "closing", header: "Closing USD" },
  { field: "debitBalance", header: "Debit balance USD" },
  { field: "creditBalance", header: "Credit balance USD" },
] as const;

function definition(presentation: "combined" | "detailed" | "both" | "by-company" = "both") {
  return templateDefinitionSchema.parse({
    version: 1,
    origin: "blank",
    importReview: "not-required",
    bindings: [
      {
        key: "assets",
        source: "account-balances",
        companyIds: [1, 2],
        accountSelections: [cash, bank],
        period: { mode: "month-to-date" },
      },
      {
        key: "liabilities",
        source: "account-balances",
        companyIds: [2],
        accountSelections: [payable],
        period: { mode: "month-to-date" },
      },
    ],
    worksheets: [
      {
        key: "summary",
        name: "Summary",
        sections: [
          {
            key: "net",
            kind: "formula",
            anchor: { row: 1, column: 1 },
            formula: {
              unit: usd,
              instructions: [
                {
                  key: "n",
                  op: "financial",
                  sheetKey: "analysis",
                  sectionKey: "groups",
                  target: { kind: "grand" },
                  metric: "closing",
                },
              ],
              result: "n",
            },
          },
        ],
      },
      {
        key: "analysis",
        name: "Analysis",
        sections: [
          {
            key: "groups",
            kind: "financial",
            anchor: { row: 2, column: 1 },
            financial: {
              groups: [
                { key: "assets", label: "Cash and banks", bindingKey: "assets" },
                { key: "liabilities", label: "Suppliers", bindingKey: "liabilities" },
              ],
              presentation,
              columns,
              grandTotal: true,
            },
          },
        ],
      },
    ],
  });
}
const section = (def: TemplateDefinition) => def.worksheets[1].sections[0] as TemplateFinancial;
const sourceColumns = [
  { key: "companyId", type: "integer", nullable: false },
  { key: "recordId", type: "integer", nullable: false },
  { key: "kind", type: "text", nullable: false },
  { key: "name", type: "text", nullable: false },
  { key: "currency", type: "text", nullable: false },
  { key: "openingSideAssumed", type: "boolean", nullable: false },
  ...["opening", "periodDebit", "periodCredit", "closing"].map((key) => ({
    key,
    type: "decimal" as const,
    nullable: false,
  })),
] as const;
function snapshot(
  def: TemplateDefinition,
  records: Record<string, ReportSourceRow[]> = { assets: [a, b], liabilities: [c] }
): ReportSnapshot {
  const request = defined(compileTemplateSnapshot(def, "2026-11-24", "UTC"), "request");
  const datasets = request.datasets.map(({ key, request }) => {
    const rows = records[key];
    const data: ReportSourceResult = {
      source: "account-balances",
      companyIds: request.companyIds,
      columns: sourceColumns,
      rows,
      basis: "posted-ledger-usd",
      from: request.from ?? null,
      asOf: request.asOf ?? null,
      consistency: "single-read-transaction",
      emptyCompanyIds: request.companyIds.filter((id) => !rows.some((row) => row.companyId === id)),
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
    companyIds: [1, 2],
    consistency: "single-postgresql-repeatable-read",
    historicalKnowledgeReconstructed: false,
    rowCount: proofs.reduce((s, p) => s + p.rowCount, 0),
    bytes: proofs.reduce((s, p) => s + p.bytes, 0),
    uniqueReads: 2,
    datasets: proofs,
  };
  return { metadata: { ...metadata, sha256: sha256(JSON.stringify(metadata)) }, datasets };
}
const plan = (def: TemplateDefinition, records?: Record<string, ReportSourceRow[]>) =>
  planReportWorksheets(def, snapshot(def, records));

describe("financial analysis", () => {
  it("combines cross-company account types without counting summary and detail twice", () => {
    const p = plan(definition());
    const r = defined(p.financialResults, "p.financialResults")[0];
    expect(r.groups[0].values).toMatchObject({
      opening: "140.00",
      debit: "40.00",
      credit: "15.00",
      movement: "25.00",
      closing: "165.00",
    });
    expect(r.grandTotal?.values).toMatchObject({
      opening: "120.00",
      debit: "45.00",
      credit: "30.00",
      movement: "15.00",
      closing: "135.00",
      debitBalance: "165.00",
      creditBalance: "30.00",
    });
    expect(r.grandTotal?.members).toHaveLength(3);
    expect(p.formulaResults?.[0].value).toBe("135");
    expect(p.sheets[1].sections[0].rowCount).toBe(5);
    expect(Object.isFrozen(r.groups[0].values)).toBe(true);
  });
  it("supports all four presentations while preserving totals", () => {
    for (const [mode, count] of [
      ["combined", 2],
      ["detailed", 3],
      ["both", 5],
      ["by-company", 3],
    ] as const) {
      const p = plan(definition(mode));
      expect(p.sheets[1].sections[0].rowCount).toBe(count);
      expect(defined(p.financialResults, "p.financialResults")[0].grandTotal?.values.closing).toBe("135.00");
    }
  });
  it("reverses signed values only, not debit and credit movement buckets", () => {
    const def = definition();
    section(def).financial.groups.forEach((g) => {
      g.sign = "credit-positive";
    });
    const r = defined(plan(def).financialResults, "plan(def).financialResults")[0];
    expect(r.groups[1].values).toEqual({
      opening: "20.00",
      debit: "5.00",
      credit: "15.00",
      movement: "10.00",
      closing: "30.00",
      debitBalance: "0.00",
      creditBalance: "30.00",
    });
    expect(r.grandTotal?.values.closing).toBe("-135.00");
  });
  it("rejects overlapping groups even when the same account is selected via another binding", () => {
    const def = definition();
    def.bindings[1].accountSelections = [bank];
    expect(() => plan(def, { assets: [a, b], liabilities: [b] })).toThrow(
      expect.objectContaining({ code: "FINANCIAL_OVERLAP" })
    );
  });
  it("rejects missing, substituted or duplicated selected records", () => {
    const def = definition();
    for (const records of [
      { assets: [a], liabilities: [c] },
      { assets: [a, { ...b, recordId: 99 }], liabilities: [c] },
    ]) {
      expect(() => plan(def, records)).toThrow(expect.objectContaining({ code: "FINANCIAL_DATA" }));
    }
    expect(() => plan(def, { assets: [a, a, b], liabilities: [c] })).toThrow(
      expect.objectContaining({ code: "FINANCIAL_OVERLAP" })
    );
  });
  it("requires a common actual period for all groups", () => {
    const def = definition();
    def.bindings[1].period = { mode: "year-to-date" };
    expect(() => plan(def)).toThrow(expect.objectContaining({ code: "FINANCIAL_PERIOD" }));
  });
  it("rejects non-USD and inconsistent accounting values", () => {
    const def = definition();
    for (const changed of [
      { ...a, currency: "EUR" },
      { ...a, closing: "121.00" },
      { ...a, periodDebit: "-30.00" },
    ]) {
      expect(() => plan(def, { assets: [changed, b], liabilities: [c] })).toThrow(
        expect.objectContaining({ code: "FINANCIAL_DATA" })
      );
    }
  });
  it("blocks assumed opening sides unless explicitly accepted", () => {
    const def = definition();
    const rows = { assets: [{ ...a, openingSideAssumed: true }, b], liabilities: [c] };
    expect(() => plan(def, rows)).toThrow(expect.objectContaining({ code: "FINANCIAL_DATA" }));
    section(def).financial.allowAssumedOpeningSide = true;
    expect(
      defined(plan(def, rows).financialResults, "plan(def, rows).financialResults")[0].assumedOpeningSideCount
    ).toBe(1);
  });
  it("requires uniform signs for grand totals and a row type for combined/detail views", () => {
    const config = section(definition()).financial;
    expect(
      financialConfigSchema.safeParse({
        ...config,
        groups: [config.groups[0], { ...config.groups[1], sign: "credit-positive" }],
      }).success
    ).toBe(false);
    expect(
      financialConfigSchema.safeParse({ ...config, columns: config.columns.filter((col) => col.field !== "rowType") })
        .success
    ).toBe(false);
  });
  it("permits explicit group sign conventions when there is no grand total", () => {
    const def = definition();
    const cfg = section(def).financial;
    cfg.grandTotal = false;
    cfg.groups[1].sign = "credit-positive";
    const summary = def.worksheets[0].sections[0];
    if (summary.kind !== "formula") throw Error("fixture");
    summary.formula.instructions = [
      {
        key: "n",
        op: "financial",
        sheetKey: "analysis",
        sectionKey: "groups",
        target: { kind: "group", groupKey: "liabilities" },
        metric: "closing",
      },
    ];
    expect(plan(def).formulaResults?.[0].value).toBe("30");
  });
  it("blocks repeated financial account lineage in cross-sheet arithmetic", () => {
    const def = definition();
    const summary = def.worksheets[0].sections[0];
    if (summary.kind !== "formula") throw Error("fixture");
    summary.formula.instructions.push(
      {
        key: "assets",
        op: "financial",
        sheetKey: "analysis",
        sectionKey: "groups",
        target: { kind: "group", groupKey: "assets" },
        metric: "closing",
      },
      { key: "duplicate", op: "add", left: "n", right: "assets" }
    );
    summary.formula.result = "duplicate";
    expect(() => plan(def)).toThrow(expect.objectContaining({ code: "FINANCIAL_OVERLAP" }));
  });
  it("renders numeric financial results in native and styled Excel paths", async () => {
    const p = plan(definition("combined"));
    const native = renderPlannedWorkbook(p, "Synthetic");
    expect(defined(native.getWorksheet("Analysis"), '"Analysis" worksheet').getCell("I5").value).toBe(135);
    const file = await renderFormattedWorkbook(p);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(toArrayBuffer(file.bytes));
    expect(defined(workbook.getWorksheet("Analysis"), '"Analysis" worksheet').getCell("I5").value).toBe(135);
    expect(defined(workbook.getWorksheet("Summary"), '"Summary" worksheet').getCell("A1").value).toBe(135);
  });
  it("fails if a group dataset is absent", () => {
    const def = definition();
    expect(() =>
      prepareFinancialAnalysis(section(def), "analysis", {
        bindings: new Map(def.bindings.map((b) => [b.key, b])),
        datasets: new Map(),
      })
    ).toThrow(expect.objectContaining({ code: "FINANCIAL_DATA" }));
  });
});
