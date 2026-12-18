/**
 * Selection reconciliation of a generated report
 * (server/services/reportBuilder/report-generation/selectionReconciliation.ts):
 * the captured rows must be exactly the companies, records, accounts, links
 * or manual inputs the template binding selected. Any extra, missing or
 * foreign row fails the report before it is delivered.
 */
import { describe, expect, it } from "vitest";
import type { TemplateBinding } from "../shared/reportBuilder/templateDefinition";
import type { ReportSourceResult, ReportSourceRow } from "../shared/reportBuilder/dataSources";
import { checkSelection } from "../server/services/reportBuilder/report-generation/selectionReconciliation";

const binding = (overrides: Partial<TemplateBinding> = {}): TemplateBinding => ({
  key: "books",
  source: "erp-containers",
  companyIds: [1],
  period: { mode: "current" },
  maxRows: 100,
  ...overrides,
});
const data = (rows: ReportSourceRow[], overrides: Partial<ReportSourceResult> = {}): ReportSourceResult => ({
  source: "erp-containers",
  companyIds: [1],
  columns: [],
  rows,
  emptyCompanyIds: [],
  basis: "current-state",
  from: null,
  asOf: null,
  consistency: "single-read-transaction",
  ...overrides,
});
const ok = (b: TemplateBinding, d: ReportSourceResult) => () => checkSelection(b, d);
const FAILED = "Reconciliation failed";

describe("scope", () => {
  it("accepts rows of the bound source and companies in any company order", () => {
    expect(
      ok(binding({ companyIds: [2, 1] }), data([{ companyId: 2, recordId: 5 }], { companyIds: [1, 2] }))
    ).not.toThrow();
  });

  it("refuses another source, other companies or a row outside the companies", () => {
    expect(ok(binding({ source: "factory-containers" }), data([]))).toThrow(FAILED);
    expect(ok(binding({ companyIds: [1, 2] }), data([]))).toThrow(FAILED);
    expect(ok(binding(), data([{ companyId: 9, recordId: 1 }]))).toThrow(FAILED);
  });
});

describe("record selections", () => {
  it("requires exactly the selected records of each company", () => {
    const selected = binding({ companyIds: [1, 2], recordIds: [5] });
    const rows = [
      { companyId: 1, recordId: 5 },
      { companyId: 2, recordId: 5 },
    ];
    expect(ok(selected, data(rows, { companyIds: [1, 2] }))).not.toThrow();
    expect(ok(selected, data(rows.slice(0, 1), { companyIds: [1, 2] }))).toThrow(FAILED);
    expect(ok(selected, data([...rows, { companyId: 1, recordId: 6 }], { companyIds: [1, 2] }))).toThrow(FAILED);
  });

  it("uses per-company record lists and falls back to the shared list", () => {
    const selected = binding({
      companyIds: [1, 2],
      recordIds: [7],
      companyRecords: [{ companyId: 1, recordIds: [5, 6] }],
    });
    const rows = [
      { companyId: 1, recordId: 5 },
      { companyId: 1, recordId: 6 },
      { companyId: 2, recordId: 7 },
    ];
    expect(ok(selected, data(rows, { companyIds: [1, 2] }))).not.toThrow();
    const onlyCompanyRecords = binding({ companyIds: [1, 2], companyRecords: [{ companyId: 1, recordIds: [5] }] });
    expect(ok(onlyCompanyRecords, data([{ companyId: 1, recordId: 5 }], { companyIds: [1, 2] }))).not.toThrow();
  });

  it("requires the bound account kind on every record row", () => {
    const selected = binding({ recordIds: [5], accountKind: "supplier" });
    expect(ok(selected, data([{ companyId: 1, recordId: 5, kind: "supplier" }]))).not.toThrow();
    expect(ok(selected, data([{ companyId: 1, recordId: 5, kind: "customer" }]))).toThrow(FAILED);
  });

  it("does not restrict rows when nothing was selected", () => {
    expect(ok(binding(), data([{ companyId: 1, recordId: 99 }]))).not.toThrow();
  });
});

describe("account selections", () => {
  const selected = binding({
    source: "account-balances",
    accountSelections: [
      { companyId: 1, accountKind: "ledger", accountId: 21 },
      { companyId: 1, accountKind: "supplier", accountId: 22 },
    ],
  });
  const rows = [
    { companyId: 1, recordId: 21, kind: "ledger" },
    { companyId: 1, recordId: 22, kind: "supplier" },
  ];
  const result = (r: ReportSourceRow[]) => data(r, { source: "account-balances", basis: "posted-ledger-usd" });

  it("requires each selected account exactly once", () => {
    expect(ok(selected, result(rows))).not.toThrow();
    expect(ok(selected, result(rows.slice(0, 1)))).toThrow(FAILED);
    expect(ok(selected, result([...rows, rows[0]]))).toThrow(FAILED);
    expect(ok(selected, result([...rows, { companyId: 1, recordId: 23, kind: "ledger" }]))).toThrow(FAILED);
    expect(ok(selected, result([rows[0], { companyId: 1, recordId: 22, kind: "voucher" }]))).toThrow(FAILED);
  });
});

describe("statements and intercompany links", () => {
  it("keeps a statement to the one selected account and kind", () => {
    const statement = binding({ source: "account-statement", recordIds: [21], accountKind: "ledger" });
    const result = (rows: ReportSourceRow[]) => data(rows, { source: "account-statement" });
    expect(ok(statement, result([{ companyId: 1, recordId: 1, accountId: 21, accountKind: "ledger" }]))).not.toThrow();
    expect(ok(statement, result([{ companyId: 1, recordId: 1, accountId: 22, accountKind: "ledger" }]))).toThrow(
      FAILED
    );
    expect(ok(statement, result([{ companyId: 1, recordId: 1, accountId: 21, accountKind: "bank" }]))).toThrow(FAILED);
  });

  it("requires each selected link once, received by a selected company", () => {
    const links = binding({ source: "intercompany-links", companyIds: [1, 2], recordIds: [8, 9] });
    const result = (rows: ReportSourceRow[]) => data(rows, { source: "intercompany-links", companyIds: [1, 2] });
    const rows = [
      { companyId: 1, recordId: 8, destinationCompanyId: 2 },
      { companyId: 2, recordId: 9, destinationCompanyId: "1" },
    ];
    expect(ok(links, result(rows))).not.toThrow();
    expect(ok(links, result(rows.slice(0, 1)))).toThrow(FAILED);
    expect(ok(links, result([rows[0], { ...rows[1], destinationCompanyId: 3 }]))).toThrow(FAILED);
    expect(ok(links, result([...rows, rows[0]]))).toThrow(FAILED);
  });
});

describe("manual inputs", () => {
  const templateId = "5f0c6f3e-6f0e-4a5b-9c8d-123456789abc";
  const manual = binding({
    source: "manual-inputs",
    manualInputs: {
      templateId,
      entries: [
        { key: "budget", kind: "money", currency: "USD" },
        { key: "bales", kind: "quantity", unit: "bale" },
        { key: "note", kind: "text" },
      ],
    },
  });
  const row = (inputKey: string, extra: Record<string, string | number | null> = {}): ReportSourceRow => ({
    companyId: 1,
    recordId: 1,
    templateId,
    inputKey,
    revision: 1,
    ...extra,
  });
  const rows = () => [
    row("budget", { kind: "money", currency: "USD" }),
    row("bales", { kind: "quantity", unit: "bale" }),
    row("note", { kind: "text" }),
  ];
  const result = (r: ReportSourceRow[]) => data(r, { source: "manual-inputs", basis: "report-manual-input" });

  it("accepts one current revision per declared input", () => {
    expect(ok(manual, result(rows()))).not.toThrow();
  });

  it.each([
    ["a missing input", (r: ReportSourceRow[]) => r.slice(0, 2)],
    ["a duplicated input key", (r: ReportSourceRow[]) => [r[0], r[1], r[1]]],
    ["an undeclared key", (r: ReportSourceRow[]) => [r[0], r[1], row("other", { kind: "text" })]],
    ["another template", (r: ReportSourceRow[]) => [r[0], r[1], row("note", { kind: "text", templateId: "x" })]],
    ["a changed kind", (r: ReportSourceRow[]) => [r[0], r[1], row("note", { kind: "date" })]],
    ["no revision", (r: ReportSourceRow[]) => [r[0], r[1], row("note", { kind: "text", revision: 0 })]],
    ["a fractional revision", (r: ReportSourceRow[]) => [r[0], r[1], row("note", { kind: "text", revision: 1.5 })]],
    ["another currency", (r: ReportSourceRow[]) => [row("budget", { kind: "money", currency: "EUR" }), r[1], r[2]]],
    ["another unit", (r: ReportSourceRow[]) => [r[0], row("bales", { kind: "quantity", unit: "kg" }), r[2]]],
  ])("refuses %s", (_label, change) => {
    expect(ok(manual, result(change(rows())))).toThrow(FAILED);
  });

  it("refuses manual input rows for a binding without declared inputs", () => {
    expect(ok(binding({ source: "manual-inputs" }), result(rows()))).toThrow(FAILED);
  });
});
