import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import type { FormulaInstruction, FormulaUnit } from "../shared/reportBuilder/formulaDefinition";
import { arithmeticUnit, equalUnit, tableTotalUnit } from "../shared/reportBuilder/formulaUnits";
import { formulaGraphIssues } from "../shared/reportBuilder/formulaGraph";
import { filterMatchesType, tableFieldIssues } from "../shared/reportBuilder/layoutFieldValidation";
import type { TemplateSection, TemplateWorksheet } from "../shared/reportBuilder/templateDefinition";
import {
  applyArithmetic,
  boundedAmount,
  type NumericFormulaValue,
} from "../server/services/reportBuilder/report-generation/formulaArithmetic";
import { tableSection } from "./helpers/reportSectionFixture";

const usd: FormulaUnit = { kind: "currency", code: "USD" };
const eur: FormulaUnit = { kind: "currency", code: "EUR" };
const scalar: FormulaUnit = { kind: "scalar" };
const bags: FormulaUnit = { kind: "quantity", label: "bags" };
const value = (amount: string, unit: FormulaUnit = usd): NumericFormulaValue => ({ amount: new Decimal(amount), unit });
const values = new Map([
  ["a", value("7")],
  ["b", value("2")],
  ["e", value("2", eur)],
  ["n", value("3", scalar)],
  ["z", value("0", scalar)],
  ["q", value("4", bags)],
]);
type Binary = "add" | "subtract" | "multiply";
const binary = (op: Binary, left: string, right: string): FormulaInstruction => ({ key: "r", op, left, right });
const divide = (left: string, right: string): FormulaInstruction => ({ key: "r", op: "divide", left, right, scale: 2 });
type Comparison = Extract<FormulaInstruction, { op: "if" }>["comparison"];
const choose = (
  comparison: Comparison,
  left: string,
  right: string,
  whenTrue = "a",
  whenFalse = "b"
): FormulaInstruction => ({
  key: "r",
  op: "if",
  left,
  right,
  comparison,
  whenTrue,
  whenFalse,
});

describe("formula arithmetic", () => {
  it.each<[string, FormulaInstruction, string, FormulaUnit]>([
    ["adds dollars", binary("add", "a", "b"), "9", usd],
    ["subtracts dollars", binary("subtract", "b", "a"), "-5", usd],
    ["scales dollars", binary("multiply", "a", "n"), "21", usd],
    ["scales by dollars", binary("multiply", "n", "a"), "21", usd],
    ["divides dollars by dollars into a ratio", divide("a", "b"), "3.5", scalar],
    ["divides dollars by a number", divide("a", "n"), "2.33", usd],
    ["negates", { key: "r", op: "negate", input: "a" }, "-7", usd],
    ["rounds", { key: "r", op: "round", input: "a", scale: 0 }, "7", usd],
    ["compares equal", choose("eq", "a", "b"), "2", usd],
    ["compares unequal", choose("ne", "a", "b"), "7", usd],
    ["compares less", choose("lt", "a", "b"), "2", usd],
    ["compares at most", choose("lte", "b", "b"), "7", usd],
    ["compares greater", choose("gt", "a", "b"), "7", usd],
    ["compares at least", choose("gte", "b", "a"), "2", usd],
  ])("%s", (_name, node, amount, unit) => {
    const result = applyArithmetic(node, values);
    expect(result.amount.toString()).toBe(amount);
    expect(result.unit).toEqual(unit);
  });
  it.each<[string, FormulaInstruction]>([
    ["dollars with euros", binary("add", "a", "e")],
    ["dollars with bags", binary("subtract", "a", "q")],
    ["dollars times dollars", binary("multiply", "a", "b")],
    ["dollars per bag", divide("a", "q")],
    ["a missing input", binary("add", "a", "x")],
    ["a choice between two units", choose("eq", "a", "b", "a", "n")],
    ["a choice between missing results", choose("eq", "a", "b", "x", "b")],
    ["a comparison across units", choose("eq", "a", "n")],
    ["a constant", { key: "r", op: "constant", value: "1", unit: usd }],
  ])("refuses %s", (_name, node) => {
    expect(() => applyArithmetic(node, values)).toThrow("Incompatible formula units");
    expect(arithmeticUnit(node, new Map([...values].map(([key, v]) => [key, v.unit])))).toBeUndefined();
  });
  it("refuses a division by zero and unreadable numbers", () => {
    expect(() => applyArithmetic(divide("a", "z"), values)).toThrow("Division by zero");
    for (const raw of [null, "1e5", "x", "9".repeat(61)])
      expect(() => boundedAmount(raw)).toThrow("bounded numeric value");
    expect(boundedAmount(-5).toString()).toBe("-5");
  });
  it("compares units by kind and name", () => {
    expect([
      equalUnit(usd, scalar),
      equalUnit(usd, eur),
      equalUnit(bags, { ...bags }),
      equalUnit(scalar, scalar),
    ]).toEqual([false, false, true, true]);
    const total = { targetField: "qty", currencyField: "currency" };
    expect(tableTotalUnit({ ...total, operation: "count" })).toEqual({ kind: "quantity", label: "records" });
    expect(tableTotalUnit({ ...total, operation: "sum", unit: bags })).toEqual(bags);
  });
});

describe("formula references", () => {
  type Formula = Extract<TemplateSection, { kind: "formula" }>;
  const ref = { sheetKey: "s", sectionKey: "t" };
  const formula = (key: string, instructions: FormulaInstruction[]): Formula => ({
    key,
    kind: "formula",
    anchor: { row: 1, column: 1 },
    formula: { unit: scalar, instructions, result: "r" },
  });
  const issues = (sections: TemplateSection[]) => {
    const sheet: TemplateWorksheet = { key: "s", name: "S", sections };
    return formulaGraphIssues([sheet]);
  };
  const constant = (key: string): FormulaInstruction => ({ key, op: "constant", value: "1", unit: scalar });
  const sum: FormulaInstruction = { key: "r", op: "sum", ...ref, field: "containerNumber" };
  it("reports unknown and unusable references", () => {
    expect(issues([formula("f", [sum])])).toContain("Unknown formula table reference");
    expect(issues([tableSection(), formula("f", [sum])])).toContain(
      "Formula numeric references require a configured compatible table total"
    );
    const financial: FormulaInstruction = {
      key: "r",
      op: "financial",
      ...ref,
      target: { kind: "grand" },
      metric: "closing",
    };
    expect(issues([tableSection(), formula("f", [financial])])).toContain("Unknown financial result reference");
    expect(issues([tableSection(), formula("f", [constant("r")])])).toEqual([]);
  });
  it("limits the number and size of formulas", () => {
    const many = Array.from({ length: 129 }, (_, i) => formula(`f${i}`, [constant("r")]));
    expect(issues(many)).toEqual(["Formula count exceeds limit"]);
    const nodes = [constant("r"), ...Array.from({ length: 63 }, (_, i) => constant(`k${i}`))];
    const heavy = Array.from({ length: 65 }, (_, i) => formula(`f${i}`, nodes));
    expect(issues(heavy)).toEqual(["Formula instruction budget exceeded"]);
  });
});

describe("table fields against a source", () => {
  const column = (key: string, type: "integer" | "decimal" | "boolean" | "date" | "text", nullable = false) => ({
    key,
    type,
    nullable,
  });
  const columns = [
    column("n", "integer"),
    column("amount", "decimal"),
    column("name", "text"),
    column("ok", "boolean"),
    column("on", "date", true),
  ];
  it.each([
    [0, 5, true],
    [0, 1.5, false],
    [1, "1.5", true],
    [1, 1.5, false],
    [2, "x", true],
    [2, 4, false],
    [3, true, true],
    [3, "true", false],
    [4, "2026-01-01", true],
    [4, "today", false],
    [4, null, true],
    [0, null, false],
  ])("matches column %s with %s: %s", (index, filter, expected) => {
    expect(filterMatchesType(columns[index], filter)).toBe(expected);
  });
  it("reports every field a table cannot use", () => {
    const check = (change: Parameters<typeof tableSection>[0]) =>
      tableFieldIssues(tableSection({ columns: [{ field: "name", header: "Name" }], ...change }), columns);
    const sum = { targetField: "amount", operation: "sum" as const };
    expect(check({ filters: [{ field: "gone", equals: "x" }] })).toEqual(["UNKNOWN_SOURCE_FIELD"]);
    expect(check({ filters: [{ field: "n", equals: "x" }] })).toEqual(["INVALID_FILTER_TYPE"]);
    expect(check({ totals: [{ ...sum, targetField: "gone", unit: bags }] })).toEqual(["UNKNOWN_SOURCE_FIELD"]);
    expect(check({ totals: [{ ...sum, targetField: "name", unit: bags }] })).toEqual(["INVALID_TOTAL_TYPE"]);
    expect(check({ totals: [{ targetField: "name", operation: "count" }] })).toEqual(["INVALID_TOTAL_TYPE"]);
    expect(check({ totals: [{ ...sum, unit: { kind: "currency", code: "USD", currencyField: "n" } }] })).toEqual([
      "INVALID_CURRENCY_FIELD",
    ]);
    expect(check({ totals: [{ ...sum, unit: { kind: "currency", code: "USD", currencyField: "name" } }] })).toEqual([]);
  });
});
