/** What a report table refuses to print, what a template must fix before publishing, and how colour rules match. */
import { describe, expect, it } from "vitest";
import type { ReportCellValue, ReportColumnType, ReportSourceResult } from "../shared/reportBuilder/dataSources";
import {
  blankTemplateDefinition,
  templateDefinitionSchema,
  type TemplateDefinition,
} from "../shared/reportBuilder/templateDefinition";
import { worksheetFormattingSchema } from "../shared/reportBuilder/worksheetFormatting";
import type { PlannedCell } from "../shared/reportBuilder/worksheetLayout";
import { defined } from "../shared/defined";
import { matchesFormattingRule } from "../server/services/reportBuilder/automation-grant/formatRuleEngine";
import { templateReadinessIssues } from "../server/services/reportBuilder/financial-amounts/templateValidation";
import { listReportSourceDescriptors } from "../server/services/reportBuilder/source-engine/sourceEngine";
import { prepareLayoutTable } from "../server/services/reportBuilder/report-generation/layoutTable";

type Source = ReportSourceResult["source"];
type Fields = Record<string, ReportCellValue>;
const TEMPLATE_ID = "00000000-0000-4000-8000-000000000001";
const usd = (currencyField = "currency", code = "USD") => ({ kind: "currency", code, currencyField });
const sum = (targetField: string, unit: Record<string, unknown> = usd()) => ({ operation: "sum", targetField, unit });
interface TableOptions {
  fields: string[];
  totals?: unknown[];
  filters?: unknown[];
  allowEmpty?: boolean;
}

function template(sections: unknown[], bindings: unknown[]): TemplateDefinition {
  return templateDefinitionSchema.parse({
    ...blankTemplateDefinition(),
    bindings,
    worksheets: [{ key: "sheet", name: "Summary", sections }],
  });
}
const tableSection = ({ fields, ...rest }: TableOptions) => ({
  key: "table",
  kind: "table",
  anchor: { row: 1, column: 1 },
  bindingKey: "rows",
  columns: fields.map((field) => ({ field, header: field })),
  ...rest,
});
const extras: Partial<Record<Source, Record<string, unknown>>> = {
  "manual-inputs": { manualInputs: { templateId: TEMPLATE_ID, entries: [{ key: "budget", kind: "text" }] } },
};
const binding = (source: Source, extra: Record<string, unknown> = {}) => ({
  key: "rows",
  source,
  companyIds: [1],
  period: { mode: "current" },
  ...extras[source],
  ...extra,
});

/** Lays out one table over rows of a real source's columns. */
function layout(source: Source, options: TableOptions, rows: Fields[], over: Partial<ReportSourceResult> = {}) {
  const section = template([tableSection(options)], [binding("factory-containers")]).worksheets[0].sections[0];
  if (section.kind !== "table") throw new Error("table expected");
  const columns = defined(
    listReportSourceDescriptors().find((descriptor) => descriptor.id === source),
    source
  ).columns;
  return prepareLayoutTable(section, {
    source,
    companyIds: [1],
    columns,
    rows: rows.map((row, index) => ({ companyId: 1, recordId: index + 1, ...row })),
    emptyCompanyIds: [],
    basis: "report-manual-input",
    from: null,
    asOf: "2026-11-24",
    consistency: "single-read-transaction",
    ...over,
  });
}

describe("report table layout", () => {
  const basis = ["inputKey", "kind", "currency", "unit", "revision"];
  const money = (amount: string, over: Fields = {}): Fields => ({
    inputKey: "budget",
    kind: "money",
    amount,
    currency: "USD",
    unit: null,
    revision: 1,
    ...over,
  });

  it("adds manual figures of one currency or one unit exactly and refuses a mixture", () => {
    const table = (rows: Fields[], totals = [sum("amount")]) =>
      layout("manual-inputs", { fields: [...basis, "amount"], totals }, rows);
    expect(table([money("0.10"), money("0.20")]).totals.get("amount")).toBe("0.3");
    const people = { kind: "quantity", currency: null, unit: "people" };
    const crew = [sum("amount", { kind: "quantity", label: "people" })];
    expect(table([money("4", people), money("3", people)], crew).totals.get("amount")).toBe("7");
    const mismatch = "Manual input total requires explicit matching units";
    expect(() => table([money("4", people), money("3", { ...people, unit: "bales" })], crew)).toThrow(mismatch);
    expect(() => table([money("1"), money("4", people)])).toThrow(mismatch);
    expect(() => table([money("1"), money("1", { currency: "EUR" })])).toThrow("Missing or mixed currency");
    expect(() => table([])).toThrow("Selected manual input unavailable");
    expect(() => layout("manual-inputs", { fields: ["inputKey", "amount"] }, [money("1")])).toThrow(
      "Manual amounts require visible key, type, unit and revision"
    );
  });

  it("prints a statement only whole, with its balance, and adds nothing but dollar movements", () => {
    const fields = ["rowKind", "runningBalance", "currency", "debit", "credit"];
    const row = { rowKind: "entry", runningBalance: "5", currency: "USD", debit: "5", credit: "0" };
    const refusal = "Statement requires complete chronological rows";
    const statement = (options: Partial<TableOptions>) =>
      layout("account-statement", { fields, ...options }, [row, { ...row, debit: "2.50" }]);
    expect(statement({ totals: [sum("debit")] }).totals.get("debit")).toBe("7.5");
    expect(() => statement({ filters: [{ field: "currency", equals: "USD" }] })).toThrow(refusal);
    expect(() => statement({ fields: ["rowKind", "debit"] })).toThrow(refusal);
    expect(() => statement({ totals: [sum("runningBalance")] })).toThrow(refusal);
    expect(() => statement({ totals: [sum("debit", usd("currency", "EUR"))] })).toThrow(refusal);
  });

  it("refuses totals over text, over differing bases and rows without the filtered field", () => {
    const containers = (options: TableOptions, rows: Fields[]) => layout("factory-containers", options, rows);
    const [text] = defined(
      listReportSourceDescriptors().find((d) => d.id === "factory-containers"),
      "containers"
    ).columns.filter((column) => column.type === "text");
    expect(() =>
      containers({ fields: [text.key], filters: [{ field: text.key, equals: "A" }] }, [{ companyId: 1 }])
    ).toThrow("Filter source field missing");
    expect(() => containers({ fields: [text.key], allowEmpty: false }, [])).toThrow("no matching records");
    const fx = ["recordId", "closing", "currency", "valuationMode", "valuationDate", "bookClosingUsd", "bookCurrency"];
    const rate = { closing: "9", currency: "EUR", valuationMode: "closing", valuationDate: "2026-11-24" };
    const row = { ...rate, recordId: 1, bookClosingUsd: "10", bookCurrency: "USD" };
    const closing = (total: unknown) => layout("account-fx-closing", { fields: fx, totals: [total] }, [row, row]);
    expect(closing(sum("closing", usd("currency", "EUR"))).totals.get("closing")).toBe("18");
    expect(closing(sum("bookClosingUsd", usd("bookCurrency"))).totals.get("bookClosingUsd")).toBe("20");
    expect(() => closing(sum("bookClosingUsd"))).toThrow("explicit matching monetary basis");
    expect(() => layout("account-fx-closing", { fields: ["closing"] }, [row])).toThrow("FX closing requires visible");
  });
});

describe("template readiness", () => {
  const codes = (definition: TemplateDefinition) => templateReadinessIssues(definition).map((issue) => issue.code);
  const financial = (groups: unknown[], extra: Record<string, unknown> = {}) => ({
    key: "balances",
    kind: "financial",
    anchor: { row: 1, column: 1 },
    financial: {
      groups,
      columns: [
        { field: "label", header: "Account" },
        { field: "closing", header: "Closing" },
        { field: "currency", header: "Currency" },
        { field: "sign", header: "Sign" },
        { field: "rowType", header: "Row" },
        { field: "group", header: "Group" },
        { field: "companyId", header: "Company" },
        { field: "accountKind", header: "Kind" },
        { field: "accountId", header: "Id" },
      ],
      ...extra,
    },
  });
  const balances = (key: string) => ({
    ...binding("account-balances", {
      accountSelections: [{ companyId: 1, accountKind: "ledger", accountId: 7 }],
      period: { mode: "month-to-date" },
    }),
    key,
  });

  it("asks for the columns that explain an amount", () => {
    const table = (source: Source, options: TableOptions, extra = {}) =>
      codes(template([tableSection(options)], [binding(source, extra)]));
    expect(table("manual-inputs", { fields: ["inputKey", "amount"] }, { period: { mode: "report-date" } })).toContain(
      "MANUAL_INPUT_BASIS_REQUIRED"
    );
    expect(codes(template([tableSection({ fields: ["containerNumber"] })], [binding("factory-containers")]))).toEqual(
      []
    );
    expect(codes(templateDefinitionSchema.parse(blankTemplateDefinition()))).toEqual(["NO_WORKSHEETS"]);
  });

  it("finds accounts counted twice, wrong sources, unmapped parts and sections off the sheet", () => {
    const groups = [
      { key: "cash", label: "Cash", bindingKey: "one" },
      { key: "bank", label: "Bank", bindingKey: "two" },
    ];
    expect(codes(template([financial(groups)], [balances("one"), balances("two")]))).toEqual([
      "FINANCIAL_GROUP_OVERLAP",
    ]);
    const wrong = { ...binding("factory-containers"), key: "two" };
    expect(() => template([financial(groups)], [balances("one"), wrong])).toThrow("requires account balance bindings");
    const pending = { key: "later", kind: "pending", label: "Later", anchor: { row: 1, column: 1 } };
    const wide = { key: "wide", kind: "label", text: "x", span: 256, anchor: { row: 5, column: 16384 } };
    expect(codes(template([pending, wide], [wrong]))).toEqual([
      "UNMAPPED_SECTION",
      "SECTION_OUTSIDE_WORKSHEET",
      "UNUSED_BINDING",
    ]);
  });
});

describe("conditional formatting rules", () => {
  const matches = (condition: unknown, value: PlannedCell["value"], type: ReportColumnType = "decimal") => {
    const formatting = worksheetFormattingSchema.parse({
      rules: [{ key: "r", sectionKey: "s", conditionField: "amount", condition, style: { bold: true } }],
    });
    return matchesFormattingRule(formatting.rules[0], { row: 1, column: 1, role: "detail", value, type });
  };
  it("compares numbers as numbers and text exactly", () => {
    const against = (value: string) =>
      ["gt", "gte", "lt", "lte"].filter((operator) => matches({ operator, value: "10" }, value));
    expect(against("10.00")).toEqual(["gte", "lte"]);
    expect(against("10.01")).toEqual(["gt", "gte"]);
    expect(against("-3")).toEqual(["lt", "lte"]);
    expect(matches({ operator: "eq", value: "5" }, "5.00")).toBe(true);
    expect(matches({ operator: "ne", value: "5" }, "5.00")).toBe(false);
    expect(matches({ operator: "eq", value: "Paid" }, "paid", "text")).toBe(false);
    expect(matches({ operator: "ne", value: "Paid" }, "Open", "text")).toBe(true);
    expect(matches({ operator: "eq", value: "5" }, null)).toBe(false);
    expect(matches({ operator: "blank" }, "", "text")).toBe(true);
    expect(matches({ operator: "notBlank" }, "x", "text")).toBe(true);
  });
  it("refuses a rule that cannot apply to the column", () => {
    expect(() => matches({ operator: "eq", value: "many" }, "5")).toThrow("Numeric rule requires a number");
    expect(() => matches({ operator: "eq", value: true }, "Paid", "text")).toThrow("does not match cell type");
    expect(() => matches({ operator: "gt", value: "1" }, "Paid", "text")).toThrow("requires numeric field");
  });
});
