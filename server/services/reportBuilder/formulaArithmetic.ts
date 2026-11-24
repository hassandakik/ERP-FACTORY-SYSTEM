import Decimal from "decimal.js";
import type { FormulaInstruction, FormulaUnit } from "@shared/reportBuilder/formulaDefinition";
import { FORMULA_LIMITS } from "@shared/reportBuilder/formulaDefinition";
import { arithmeticUnit } from "@shared/reportBuilder/formulaUnits";
import { WorksheetLayoutError } from "@shared/reportBuilder/worksheetLayout";

const Exact = Decimal.clone({ precision: 150, rounding: Decimal.ROUND_HALF_UP });
export interface NumericFormulaValue {
  amount: Decimal;
  unit: FormulaUnit;
}
export function boundedAmount(raw: unknown): Decimal {
  if (
    (typeof raw !== "string" && typeof raw !== "number") ||
    !/^-?\d+(\.\d+)?$/.test(String(raw)) ||
    String(raw).length > FORMULA_LIMITS.digits
  ) {
    throw new WorksheetLayoutError("FORMULA_VALUE", "Formula requires a bounded numeric value");
  }
  return new Exact(raw);
}
export function checked(amount: Decimal, unit: FormulaUnit): NumericFormulaValue {
  // Check exponent before toFixed to avoid huge intermediate allocations.
  if (
    !amount.isFinite() ||
    Math.abs(amount.e) > FORMULA_LIMITS.digits ||
    amount.toFixed().length > FORMULA_LIMITS.digits
  ) {
    throw new WorksheetLayoutError("FORMULA_LIMIT", "Formula numeric result exceeds supported precision");
  }
  return { amount, unit };
}
type UnaryInstruction = Extract<FormulaInstruction, { input: string }>;
type BinaryInstruction = Extract<FormulaInstruction, { left: string }>;
type Comparison = Extract<FormulaInstruction, { op: "if" }>["comparison"];

function inputValue(values: ReadonlyMap<string, NumericFormulaValue>, key: string): NumericFormulaValue {
  const v = values.get(key);
  if (!v) throw new WorksheetLayoutError("FORMULA_REFERENCE", "Formula instruction input missing");
  return v;
}
function unaryAmount(node: UnaryInstruction, a: NumericFormulaValue): Decimal {
  if (node.op === "abs") return a.amount.abs();
  if (node.op === "negate") return a.amount.neg();
  return a.amount.toDecimalPlaces("scale" in node ? node.scale : 0, Decimal.ROUND_HALF_UP);
}
function comparisonHolds(comparison: Comparison, order: number): boolean {
  if (comparison === "eq") return order === 0;
  if (comparison === "ne") return order !== 0;
  if (comparison === "lt") return order < 0;
  if (comparison === "lte") return order <= 0;
  if (comparison === "gt") return order > 0;
  return order >= 0;
}
function divideAmount(a: NumericFormulaValue, b: NumericFormulaValue, scale: number): Decimal {
  if (b.amount.isZero()) throw new WorksheetLayoutError("FORMULA_VALUE", "Division by zero");
  return a.amount.div(b.amount).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP);
}
function binaryResult(
  node: BinaryInstruction,
  values: ReadonlyMap<string, NumericFormulaValue>,
  unit: FormulaUnit
): NumericFormulaValue {
  const a = inputValue(values, node.left);
  const b = inputValue(values, node.right);
  switch (node.op) {
    case "add":
      return checked(a.amount.plus(b.amount), unit);
    case "subtract":
      return checked(a.amount.minus(b.amount), unit);
    case "multiply":
      return checked(a.amount.times(b.amount), unit);
    case "divide":
      return checked(divideAmount(a, b, node.scale), unit);
    case "if": {
      const match = comparisonHolds(node.comparison, a.amount.cmp(b.amount));
      return checked(inputValue(values, match ? node.whenTrue : node.whenFalse).amount, unit);
    }
  }
}
export function applyArithmetic(
  node: FormulaInstruction,
  values: ReadonlyMap<string, NumericFormulaValue>
): NumericFormulaValue {
  const unit = arithmeticUnit(node, new Map([...values].map(([key, value]) => [key, value.unit])));
  if (!unit) throw new WorksheetLayoutError("FORMULA_UNIT", "Incompatible formula units");
  if ("input" in node) {
    const a = inputValue(values, node.input);
    return checked(unaryAmount(node, a), a.unit);
  }
  if (!("left" in node)) throw new WorksheetLayoutError("FORMULA_REFERENCE", "Unexpected arithmetic instruction");
  return binaryResult(node, values, unit);
}
