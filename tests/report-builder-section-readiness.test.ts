import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { ReportSourceResult } from "../shared/reportBuilder/dataSources";
import { operationalConfigSchema } from "../shared/reportBuilder/operationalConfig";
import { statementConfigSchema } from "../shared/reportBuilder/statementConfig";
import type { TemplateBinding, TemplateSection, TemplateTable } from "../shared/reportBuilder/templateDefinition";
import type { SectionRange } from "../shared/reportBuilder/worksheetLayout";
import {
  checkSectionReadiness,
  type ReadinessScope,
} from "../server/services/reportBuilder/financial-amounts/templateSectionReadiness";
import { prepareLayoutTable } from "../server/services/reportBuilder/report-generation/layoutTable";
import { verifySection } from "../server/services/reportBuilder/report-generation/sectionReconciliation";
import { listReportSourceDescriptors } from "../server/services/reportBuilder/source-engine/sourceEngine";
import {
  logisticsRow as container,
  sourceData as data,
  tableSection as table,
  type Cell,
} from "./helpers/reportSectionFixture";

const invalidField = expect.objectContaining({ code: "INVALID_FIELD" });

describe("section readiness", () => {
  const usd = { kind: "currency" as const, code: "USD", currencyField: "currency" };
  const bindingOf = (key: string, source: TemplateBinding["source"], change = {}): TemplateBinding => ({
    key,
    source,
    companyIds: [1],
    period: { mode: "current" },
    maxRows: 10,
    ...change,
  });
  const check = (section: TemplateSection, bindings: TemplateBinding[] = []) => {
    const scope: ReadinessScope = {
      descriptors: new Map(listReportSourceDescriptors().map((d) => [d.id, d.columns])),
      bindings: new Map(bindings.map((b) => [b.key, b])),
      used: new Set(),
      issues: [],
    };
    checkSectionReadiness("s", section, scope);
    return { codes: scope.issues.map((i) => i.code), used: [...scope.used] };
  };
  const columns = (...fields: string[]) => fields.map((field) => ({ field, header: field }));
  it("reports positions outside the sheet, allowing relative placement", () => {
    const label = { key: "l", kind: "label" as const, text: "x", span: 3 };
    expect(check({ ...label, anchor: { row: 1, column: 511 } }).codes).toEqual(["SECTION_OUTSIDE_WORKSHEET"]);
    const right = { relativeTo: "x", direction: "right" as const, gap: 1 };
    expect(check({ ...label, anchor: { row: 1, column: 511 }, placement: right }).codes).toEqual([]);
    const totals = [{ operation: "count" as const, targetField: "recordId" }];
    const erp = [bindingOf("erp", "erp-logistics")];
    expect(check(table({ anchor: { row: 49999, column: 1 }, totals }), erp).codes).toContain(
      "SECTION_OUTSIDE_WORKSHEET"
    );
    expect(check(table({ anchor: { row: 49999, column: 1 } }), erp).codes).toEqual([]);
  });
  it("checks the sources and members of a financial section", () => {
    const financial = (change: object = {}): TemplateSection => ({
      key: "f",
      kind: "financial",
      anchor: { row: 1, column: 1 },
      financial: {
        groups: ["a", "b"].map((k) => ({ key: k, label: k, bindingKey: k, sign: "debit-positive" as const })),
        presentation: "combined",
        columns: [
          { field: "label", header: "L" },
          { field: "closing", header: "C" },
        ],
        grandTotal: true,
        elimination: { mode: "matched-full-account-pairs", bindingKey: "links" },
        allowAssumedOpeningSide: false,
        ...change,
      },
    });
    const ledger = (key: string, ids: number[]) =>
      bindingOf(key, "account-balances", { accountKind: "ledger", recordIds: ids });
    const links = bindingOf("links", "intercompany-links");
    expect(check(financial(), [ledger("a", [1]), ledger("b", [2]), links])).toEqual({
      codes: [],
      used: ["links", "a", "b"],
    });
    expect(check(financial(), [ledger("a", [1]), ledger("b", [1]), links]).codes).toEqual(["FINANCIAL_GROUP_OVERLAP"]);
    expect(check(financial(), [ledger("a", [1]), bindingOf("b", "erp-containers")]).codes).toEqual([
      "INVALID_ELIMINATION_BINDING",
      "INVALID_FINANCIAL_BINDING",
    ]);
    expect(check(financial({ elimination: undefined, grandTotal: false }), []).codes).toEqual([
      "INVALID_FINANCIAL_BINDING",
      "INVALID_FINANCIAL_BINDING",
    ]);
  });
  it("requires the columns that explain exchange, statement and manual amounts", () => {
    const fx = [bindingOf("erp", "account-fx-closing")];
    expect(check(table({ columns: columns("closing") }), fx).codes).toEqual(["FX_BASIS_LABELS_REQUIRED"]);
    expect(
      check(table({ columns: columns("closing", "currency", "valuationMode", "valuationDate") }), fx).codes
    ).toEqual([]);
    const statement = [bindingOf("erp", "account-statement")];
    const shown = columns("rowKind", "runningBalance", "currency", "debit");
    const sum = { operation: "sum" as const, targetField: "debit", unit: usd };
    const codes = (change: Partial<TemplateTable>) => check(table({ columns: shown, ...change }), statement).codes;
    expect(codes({ totals: [sum] })).toEqual([]);
    expect(codes({ columns: columns("debit") })).toEqual(["STATEMENT_LAYOUT_INVALID"]);
    expect(codes({ filters: [{ field: "rowKind", equals: "posted" }] })).toEqual(["STATEMENT_LAYOUT_INVALID"]);
    for (const total of [
      { ...sum, targetField: "runningBalance" },
      { ...sum, unit: { ...usd, code: "EUR" } },
      { ...sum, unit: { ...usd, currencyField: "rowKind" } },
      { ...sum, unit: { kind: "quantity" as const, label: "x" } },
      { operation: "count" as const, targetField: "debit" },
    ])
      expect(codes({ totals: [total] })).toContain("STATEMENT_LAYOUT_INVALID");
    expect(check(table({ columns: columns("amount") }), [bindingOf("erp", "manual-inputs")]).codes).toContain(
      "MANUAL_INPUT_BASIS_REQUIRED"
    );
    expect(check(table()).codes).toEqual(["UNKNOWN_SOURCE_FIELD"]);
  });
  it("offers derived columns and marks the extra bindings as used", () => {
    const operational = operationalConfigSchema.parse({ mode: "logistics", additionalBindingKeys: ["sp"] });
    const erp = [bindingOf("erp", "erp-logistics")];
    expect(check(table({ columns: columns("isOverdue") }), erp).codes).toEqual(["UNKNOWN_SOURCE_FIELD"]);
    expect(check(table({ columns: columns("isOverdue"), operational }), erp)).toEqual({
      codes: [],
      used: ["erp", "sp"],
    });
    const statement = statementConfigSchema.parse({ containerBindingKey: "c", dueDateBindingKey: "d" });
    const shown = columns("rowKind", "runningBalance", "currency", "dueDate");
    expect(check(table({ columns: shown, statement }), [bindingOf("erp", "account-statement")])).toEqual({
      codes: [],
      used: ["erp", "c", "d"],
    });
  });
});

describe("planned table totals and reconciliation", () => {
  const rows = [container(1), container(2, { dutyFee: "50.25" })];
  const fee = {
    operation: "sum" as const,
    targetField: "dutyFee",
    unit: { kind: "currency" as const, code: "USD", currencyField: "feeCurrency" },
  };
  const source = data("erp-logistics", rows);
  it("sums fees exactly and refuses totals it cannot explain", () => {
    expect(prepareLayoutTable(table({ totals: [fee] }), source).totals.get("dutyFee")).toBe("150.25");
    const total = (change: object) => () => prepareLayoutTable(table({ totals: [{ ...fee, ...change }] }), source);
    expect(total({ targetField: "gone" })).toThrow(invalidField);
    expect(total({ targetField: "agent" })).toThrow(invalidField);
    expect(total({ unit: { ...fee.unit, code: "EUR" } })).toThrow(expect.objectContaining({ code: "INVALID_TOTAL" }));
  });
  const at = (top: number, bottom = top) => ({ top, bottom, left: 1, right: 2 });
  const range = (change: Partial<SectionRange> = {}): SectionRange => ({
    key: "t",
    kind: "table",
    originalAnchor: { row: 1, column: 1 },
    bounds: at(1, 4),
    header: at(1),
    data: at(2, 3),
    empty: null,
    footer: at(4),
    rowCount: 2,
    columns: [
      { field: "containerNumber", type: "text", column: 1, data: at(2, 3) },
      { field: "dutyFee", type: "decimal", column: 2, data: at(2, 3) },
    ],
    ...change,
  });
  const section = table({
    columns: [
      { field: "containerNumber", header: "Container" },
      { field: "dutyFee", header: "Duty" },
    ],
    totals: [fee],
  });
  const verify = (cells: Cell[][], of = section, where = range(), captured: ReportSourceResult | null = source) => {
    const issues: string[] = [];
    verifySection(of, where, {
      plan: { version: 1, origin: "blank", snapshotSha256: null, sheets: [], occupiedCells: 0 },
      datasets: new Map(captured ? [["erp", captured]] : []),
      get: (row, column) => cells[row - 1]?.[column - 1] ?? null,
      sheetKey: "s",
      loc: { sheetKey: "s", sectionKey: "t" },
      add: (code) => issues.push(code),
    });
    return issues;
  };
  const head: Cell[] = ["Container", "Duty"];
  const good: Cell[][] = [head, ["C1", "100.00"], ["C2", "50.25"], [null, "150.25"]];
  const failed = "Reconciliation failed";
  it("accepts matching cells and refuses any difference", () => {
    expect(verify(good)).toEqual([]);
    expect(() => verify([head, ["C1", "100.00"], ["C2", "50.25"], [null, "150.24"]])).toThrow(failed);
    expect(() => verify([head, ["C9", "100.00"], ["C2", "50.25"], [null, "150.25"]])).toThrow(failed);
    expect(() => verify(good, section, range({ footer: null }))).toThrow(failed);
    expect(() => verify(good, section, range({ rowCount: 1 }))).toThrow(failed);
    expect(() => verify(good, section, range(), null)).toThrow(failed);
    expect(() => verify([["Other", "Duty"], ...good.slice(1)])).toThrow(failed);
    const count = { ...section, totals: [{ operation: "count" as const, targetField: "dutyFee" }] };
    expect(verify([head, good[1], good[2], [null, 2]], count)).toEqual([]);
  });
  it("accepts an empty table only when it is allowed and says so", () => {
    const none = { ...source, rows: [] };
    const empty = range({ rowCount: 0, data: null, empty: at(2), footer: at(3) });
    const cells: Cell[][] = [head, ["No records"], [null, "0"]];
    expect(verify(cells, section, empty, none)).toEqual(["EMPTY_ALLOWED_TABLE"]);
    expect(() => verify(cells, { ...section, allowEmpty: false }, empty, none)).toThrow(failed);
    expect(() => verify(cells, { ...section, emptyLabel: "Nothing" }, empty, none)).toThrow(failed);
    expect(() => verify(cells, section, { ...empty, empty: null }, none)).toThrow(failed);
  });
  it("warns on duty estimates and compares statement rows directly", () => {
    const operational = operationalConfigSchema.parse({
      mode: "duties",
      balanceBindingKey: "l",
      coverageConfirmed: true,
      agents: [{ companyId: 1, agent: "a", accountId: 1, sign: "debit-positive" }],
    });
    expect(verify(good, { ...section, operational })).toEqual(["OPERATIONAL_ESTIMATE_REVIEW"]);
    const statement = statementConfigSchema.parse({});
    expect(verify(good, { ...section, statement })).toEqual([]);
    expect(() => verify([head, ["C9", "100.00"], ...good.slice(2)], { ...section, statement })).toThrow(failed);
    expect(() => verify(good, { ...section, statement }, range({ rowCount: 1 }))).toThrow(failed);
  });
  it("compares a formula cell with its stored result", () => {
    const unit = { kind: "scalar" as const };
    const formula: TemplateSection = {
      key: "f",
      kind: "formula",
      anchor: { row: 1, column: 1 },
      formula: { unit, instructions: [{ key: "a", op: "constant", value: "1.5", unit }], result: "a" },
    };
    const run = (value: string) => () =>
      verifySection(formula, range({ key: "f", kind: "formula" }), {
        plan: {
          version: 1,
          origin: "blank",
          snapshotSha256: null,
          sheets: [],
          occupiedCells: 1,
          formulaResults: [{ sheetKey: "s", sectionKey: "f", value, unit }],
        },
        datasets: new Map(),
        get: () => new Decimal("1.5").toFixed(),
        sheetKey: "s",
        loc: { sheetKey: "s", sectionKey: "f" },
        add: () => undefined,
      });
    expect(run("1.50")).not.toThrow();
    expect(run("1.51")).toThrow(failed);
  });
});
